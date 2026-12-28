/**
 * 解答用紙定義 → 採点試験変換
 *
 * renderer側から受け取った multiPageLayout + ページのPNG（renderer の Canvas で描いたもの）
 * → PNG保存（sharp で符号化し直す） + Exam + ExamPage + CropRegion 作成
 */

import * as fsPromises from "fs/promises"
import * as path from "path"

import type {
  AnswerSheetDefinition,
  SubQuestion,
} from "../../../src/types/answerSheetDefinition.types"
import type {
  ComputedCell,
  ComputedMultiPageLayout,
} from "../../../src/types/answerSheetLayout.types"
import type { OMRCellConfig } from "../../../src/types/omr.types"
import {
  getMasterAnswersDirectory,
  getRelativePathFromSharedFiles,
} from "../dataManager"
import { encodePng } from "../imageOps"
import prisma from "../prisma/client"
import { saveOmrRows } from "../prisma/cropRegionOmrConfig"
import { createExam } from "../prisma/exam"
import { createExamPage } from "../prisma/examPage"

/** 採点枠1つに付けるマーク欄の1行（設定と、バブルの位置を取るセル） */
interface MergedOmrRow {
  config: OMRCellConfig
  /** 行の名前（完答の枠では枝問の名前。1行だけの枠では null） */
  label: string | null
  sourceCell: ComputedCell
}

/**
 * 完答の小問の枝問セルから、まとめた枠のマーク欄の行を作る。
 *
 * 枝問が全部マーク欄なら、枝問ごとに1行（枝問の順・枝問の名前・それぞれのセルのバブル位置）。
 * マーク欄でない枝問が混じるなら自動採点の対象にしない（行を付けない）: 書いた答えを
 * 見ずに、マーク欄だけで正誤を決めてしまうため。
 * 枝問にマーク欄が無く小問にあるなら、小問の1行を最初の枝問のセルの位置で付ける
 */
function fullCreditOmrRows(
  branchCells: ComputedCell[],
  subQuestion: SubQuestion,
  omrCellConfigs: Record<string, OMRCellConfig>,
  subQuestionKey: string
): MergedOmrRow[] {
  const branchRows = branchCells.map((branchCell) => {
    const branchIndex = branchCell.questionPath[2]
    return {
      config: omrCellConfigs[branchCell.questionPath.join("-")],
      label: subQuestion.branchQuestions[branchIndex]?.label ?? null,
      sourceCell: branchCell,
    }
  })
  const markedRows = branchRows.flatMap((branchRow) =>
    branchRow.config ? [{ ...branchRow, config: branchRow.config }] : []
  )
  if (markedRows.length > 0) {
    return markedRows.length === branchRows.length ? markedRows : []
  }
  const subQuestionConfig = omrCellConfigs[subQuestionKey]
  const [firstBranchCell] = branchCells
  return subQuestionConfig && firstBranchCell
    ? [{ config: subQuestionConfig, label: null, sourceCell: firstBranchCell }]
    : []
}

/**
 * 解答用紙定義を採点試験に変換
 * renderer側からmultiPageLayout + ページのPNGを受け取り、PNG保存→DB作成
 */
export async function convertToExam(
  definition: AnswerSheetDefinition,
  userId: string,
  multiPageLayout: ComputedMultiPageLayout,
  answerSheetPngPages: Uint8Array[],
  modelAnswerPngPages: Uint8Array[]
): Promise<string> {
  try {
    // 0. OMR設定を問題定義から抽出
    const omrCellConfigs: Record<string, OMRCellConfig> = {}
    definition.majorQuestions.forEach((major, mi) => {
      major.subQuestions.forEach((sub, si) => {
        if (sub.omrConfig) {
          omrCellConfigs[`${mi}-${si}`] = sub.omrConfig
        }
        sub.branchQuestions.forEach((branch, bi) => {
          if (branch.omrConfig) {
            omrCellConfigs[`${mi}-${si}-${bi}`] = branch.omrConfig
          }
        })
      })
    })

    // 1. 試験作成
    const exam = await createExam(
      {
        examName: definition.name,
        description: `解答用紙ビルダーから生成（${definition.settings.paperSize} ${definition.settings.orientation}、${multiPageLayout.totalPages}ページ）`,
        markerCorrectionEnabled: definition.settings.omrMarkers.enabled,
      },
      userId
    )

    // 2. 画像ファイル保存 + DB作成（ページごと）
    const masterDir = getMasterAnswersDirectory(exam.id)
    await fsPromises.mkdir(masterDir, { recursive: true })

    let globalOrderIndex = 0

    for (let pi = 0; pi < multiPageLayout.totalPages; pi++) {
      const pageLayout = multiPageLayout.pages[pi]
      const timestamp = Date.now() + pi

      // 模範解答PNG保存
      const masterImageFileName = `master-${timestamp}.png`
      const masterImagePath = path.join(masterDir, masterImageFileName)
      await fsPromises.writeFile(
        masterImagePath,
        await encodePng(modelAnswerPngPages[pi])
      )
      const relativeMasterPath = getRelativePathFromSharedFiles(masterImagePath)

      // 答案テンプレートPNG保存
      const templateFileName = `template-${timestamp}.png`
      const templatePath = path.join(masterDir, templateFileName)
      await fsPromises.writeFile(
        templatePath,
        await encodePng(answerSheetPngPages[pi])
      )

      // ExamPage作成（模範解答画像はページ自身が持つ）
      const examPage = await createExamPage({
        examId: exam.id,
        pageNumber: pi + 1,
        imagePath: relativeMasterPath,
        pageSize: definition.settings.paperSize ?? "A4",
      })

      // CropRegion作成（このページの解答セルのみ）
      // 枝問配点オフの場合、同一小問の枝問セルを1つの領域に統合する
      const answerCells = pageLayout.cells.filter(
        (cell) => cell.cellType === "answer"
      )

      // 枝問配点オフの小問を特定し、枝問セルをグループ化
      const mergedCells: Array<{
        label: string
        normalizedX: number
        normalizedY: number
        normalizedW: number
        normalizedH: number
        points: number
        /** マーク欄の行（完答の小問なら枝問ごとに1行。マーク欄でなければ空） */
        omrRows: MergedOmrRow[]
      }> = []
      const processedKeys = new Set<string>()

      for (const cell of answerCells) {
        const [mi, si, bi] = cell.questionPath
        const isBranch = bi !== undefined

        if (isBranch) {
          const key = `${mi}-${si}`
          if (processedKeys.has(key)) continue

          const sub = definition.majorQuestions[mi]?.subQuestions[si]
          if (sub?.usesBranchPoints === false) {
            // 同一小問の全枝問セル（同一ページ内）を統合
            processedKeys.add(key)
            const siblings = answerCells.filter(
              (cell) =>
                cell.questionPath[0] === mi &&
                cell.questionPath[1] === si &&
                cell.questionPath.length === 3
            )
            const minX = Math.min(...siblings.map((cell) => cell.normalizedX))
            const minY = Math.min(...siblings.map((cell) => cell.normalizedY))
            const maxX = Math.max(
              ...siblings.map((cell) => cell.normalizedX + cell.normalizedW)
            )
            const maxY = Math.max(
              ...siblings.map((cell) => cell.normalizedY + cell.normalizedH)
            )
            // 他のセルと同じ「大問-小問」の形にする（枝問は1つの設問へまとめた
            // ので付けない）。小問が無名なら大問だけ（例: 「3」）。小問名だけだと
            // 無名の小問でラベルが空になり、名前付きでも「(1)」だけで大問が抜ける
            const majorLabel = definition.majorQuestions[mi]?.label ?? ""
            mergedCells.push({
              label: [majorLabel, sub.label].filter(Boolean).join("-"),
              normalizedX: minX,
              normalizedY: minY,
              normalizedW: maxX - minX,
              normalizedH: maxY - minY,
              points: sub.points,
              omrRows: fullCreditOmrRows(siblings, sub, omrCellConfigs, key),
            })
            continue
          }
        }

        // 通常セル（枝問配点オン or 枝問なし）
        const cellKey = cell.questionPath.join("-")
        const omrConfig = omrCellConfigs[cellKey]
        mergedCells.push({
          label: cell.label,
          normalizedX: cell.normalizedX,
          normalizedY: cell.normalizedY,
          normalizedW: cell.normalizedW,
          normalizedH: cell.normalizedH,
          points: cell.points,
          omrRows: omrConfig
            ? [{ config: omrConfig, label: null, sourceCell: cell }]
            : [],
        })
      }

      for (const cell of mergedCells) {
        const cropRegion = await prisma.cropRegion.create({
          data: {
            examPageId: examPage.id,
            label: cell.label,
            type: "QUESTION_ANSWER",
            x: cell.normalizedX,
            y: cell.normalizedY,
            width: cell.normalizedW,
            height: cell.normalizedH,
            points: cell.points,
            orderIndex: globalOrderIndex++,
          },
        })

        // OMR設定をDBに保存（行ごとに、バブルの位置情報含む）
        if (cell.omrRows.length > 0) {
          await saveOmrRows({
            cropRegionId: cropRegion.id,
            omrRowsUnordered: false,
            rows: cell.omrRows.map((omrRow) => {
              const bubbles = omrRow.sourceCell.omrBubbles
              return {
                label: omrRow.label,
                type: "choice",
                numChoices: omrRow.config.numChoices,
                choiceLayout: omrRow.config.layout,
                choiceOptions: omrRow.config.labels.map((label, idx) => ({
                  choiceIndex: idx,
                  label,
                  isCorrect: omrRow.config.correctAnswers.includes(idx),
                  normalizedCx: bubbles?.[idx]?.normalizedCx ?? null,
                  normalizedCy: bubbles?.[idx]?.normalizedCy ?? null,
                  normalizedWidth: bubbles?.[idx]?.normalizedWidth ?? null,
                  normalizedHeight: bubbles?.[idx]?.normalizedHeight ?? null,
                })),
              }
            }),
          })
        }
      }

      // CropRegion作成（ヘッダーフィールドのlinkedRegionType）
      const linkedFields = pageLayout.headerFields.filter(
        (headerField) => headerField.linkedRegionType
      )
      for (const headerField of linkedFields) {
        const normalizedX = headerField.x / multiPageLayout.pageWidthMm
        const normalizedY = headerField.y / multiPageLayout.pageHeightMm
        const normalizedW = headerField.width / multiPageLayout.pageWidthMm
        const normalizedH = headerField.height / multiPageLayout.pageHeightMm
        await prisma.cropRegion.create({
          data: {
            examPageId: examPage.id,
            label: headerField.label,
            type: headerField.linkedRegionType!,
            x: normalizedX,
            y: normalizedY,
            width: normalizedW,
            height: normalizedH,
            points: null,
            orderIndex: globalOrderIndex++,
          },
        })
      }
    }

    // OMR設定はCropRegionOmrConfigテーブルに保存済み（omr-template.json不要）

    return exam.id
  } catch (error) {
    console.error("Failed to convert answer sheet to exam:", error)
    throw error
  }
}
