"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useCallback, useEffect, useState } from "react"

import { cropRegionsQuery } from "@/queries/cropRegion"
import { studentAnswerImagesQuery } from "@/queries/exam"
import {
  batchRecognizeOmr,
  detectMasterMarkers,
  omrConfigsQuery,
  subscribeOmrBatchProgress,
} from "@/queries/omr"
import { batchUpdateQuestionScoresMutation } from "@/queries/scoring"
import type {
  CropRegionOmrConfigWithOptions,
  OMRBatchProgress,
  OMRSheetResult,
} from "@/types/omr.types"

import {
  buildCellConfigs,
  buildCellsFromRegions,
  expectedCornersOf,
  pointsMapOf,
  unorderedRegionIdsOf,
} from "../utils/omrRecognitionInput"
import {
  recommendAreaThreshold,
  recommendMinInkDarkness,
  type ReevaluatedScoreEntry,
  reevaluateWithThreshold,
  type ScoringResultSummary,
} from "../utils/reevaluateResults"

/** 未取得のときに毎回新しい配列を作らないための空値 */
const EMPTY_OMR_CONFIGS: CropRegionOmrConfigWithOptions[] = []

/** 分布から算出できなかったときに使う塗りつぶし判定閾値 */
const DEFAULT_AREA_THRESHOLD = 0.4

/** 低信頼として保留に落とす閾値 */
const DEFAULT_CONFIDENCE_THRESHOLD = 0.7

/** 隅のマーカーで問題のあった答案1枚（ダイアログで生徒を名指しする） */
export interface MarkerIssueSheet {
  examStudentId: string | undefined
  studentName: string
  /** 失敗の理由、または推定した隅 */
  detail: string
}

interface OmrAutoScoringState {
  /** 認識処理中か */
  isRecognizing: boolean
  /** 採点反映中か */
  isApplying: boolean
  /** バッチ進捗 */
  progress: OMRBatchProgress | null
  /** 認識結果（生徒ごと） */
  sheetResults: OMRSheetResult[]
  /** 初回バッチの不変コピー（閾値再評価のソース） */
  originalSheetResults: OMRSheetResult[]
  /** 自動採点エントリ（全生徒分） */
  scoreEntries: Map<string, ReevaluatedScoreEntry[]>
  /** 結果サマリー */
  summary: ScoringResultSummary | null
  /** エラー */
  error: string | null
  /** 塗りつぶし判定閾値 */
  areaThreshold: number
  /** 信頼度閾値 */
  confidenceThreshold: number
  /** 配点マップ（cropRegionId → points） */
  pointsMap: Record<string, number>
  /** 順不同の採点領域の id（完答の枠） */
  unorderedRegionIds: string[]
  /** 分布から算出した推奨areaThreshold（算出不能なら null） */
  recommendedAreaThreshold: number | null
  /** 分布から算出したマークと見なす濃さの下限（消し跡が無ければ null） */
  minInkDarkness: number | null
  /** 隅のマーカーが検出できず、認識から外れた答案 */
  markerFailedSheets: MarkerIssueSheet[]
  /** 隅を1つ推定して読み取った答案（位置がずれていないか確認してほしい） */
  markerEstimatedSheets: MarkerIssueSheet[]
}

/**
 * OMR自動採点のパイプラインを管理するフック
 */
export function useOmrAutoScoring(examId: string) {
  const queryClient = useQueryClient()
  const { mutateAsync: batchUpdateQuestionScores } = useMutation(
    batchUpdateQuestionScoresMutation(examId)
  )

  // OMR設定はキャッシュが持つ。認識の途中でも同じキーから引く
  const { data: omrConfigs = EMPTY_OMR_CONFIGS } = useQuery(
    omrConfigsQuery(examId)
  )

  const [state, setState] = useState<OmrAutoScoringState>({
    isRecognizing: false,
    isApplying: false,
    progress: null,
    sheetResults: [],
    originalSheetResults: [],
    scoreEntries: new Map(),
    summary: null,
    error: null,
    areaThreshold: DEFAULT_AREA_THRESHOLD,
    confidenceThreshold: DEFAULT_CONFIDENCE_THRESHOLD,
    pointsMap: {},
    unorderedRegionIds: [],
    recommendedAreaThreshold: null,
    minInkDarkness: null,
    markerFailedSheets: [],
    markerEstimatedSheets: [],
  })

  /** バッチ進捗リスナー */
  useEffect(() => {
    const unsubscribe = subscribeOmrBatchProgress((progress) => {
      setState((prev) => ({ ...prev, progress }))
    })
    return unsubscribe
  }, [])

  /**
   * OMR認識実行
   * CropRegionOmrConfigからOMRCellConfigへの変換→バッチ認識→自動採点
   */
  const runRecognition = useCallback(async () => {
    setState((prev) => ({
      ...prev,
      isRecognizing: true,
      sheetResults: [],
      scoreEntries: new Map(),
      summary: null,
      error: null,
      progress: null,
      markerFailedSheets: [],
      markerEstimatedSheets: [],
    }))

    try {
      // 1. OMR設定を取得（キャッシュ経由。表示と同じ行を使う）
      const configs = await queryClient.fetchQuery(omrConfigsQuery(examId))
      if (configs.length === 0) {
        setState((prev) => ({
          ...prev,
          isRecognizing: false,
          error: "OMR設定がありません",
        }))
        return
      }

      // 2. マスターマーカー検出
      const markerResult = await detectMasterMarkers(examId)
      // 4マーカー揃ったページが1枚も無ければ認識できない
      if (markerResult.pages.every((page) => !page.result.success)) {
        setState((prev) => ({
          ...prev,
          isRecognizing: false,
          error: `模範解答のOMRマーカーを検出できませんでした（${markerResult.pages[0]?.result.error ?? ""}）`,
        }))
        return
      }

      // 3. DBからOMR設定を読み込み、cellConfigsを構築
      const cellConfigs = buildCellConfigs(configs)
      // null は「自動算出」。ユーザーが明示した上書き値だけをそのまま渡す
      const recognitionParams = {
        colorThreshold: configs[0].colorThreshold,
        areaThreshold: configs[0].areaThreshold ?? DEFAULT_AREA_THRESHOLD,
        confidenceThreshold: DEFAULT_CONFIDENCE_THRESHOLD,
      }

      // 4. 答案画像を取得（全生徒分）
      // ページ1のみ対応（OMR設定はページ1前提）
      const page1 = markerResult.pages.find((page) => page.pageNumber === 1)
      if (!page1 || !page1.result.success) {
        setState((prev) => ({
          ...prev,
          isRecognizing: false,
          // 模範解答の隅は推定しない。ここがずれると全答案の位置合わせがずれる
          error: `模範解答のページ1のOMRマーカーが検出できません（${page1?.result.error ?? "ページ1がありません"}）`,
        }))
        return
      }

      // 期待されるコーナー座標を構築
      const expectedCorners = expectedCornersOf(page1.result)

      // 5. 答案画像パスを収集
      const cropRegions = await queryClient.fetchQuery(cropRegionsQuery(examId))
      const page1Regions = cropRegions.filter(
        (cropRegion) => cropRegion.examPage?.pageNumber === 1
      )
      if (page1Regions.length === 0) {
        setState((prev) => ({
          ...prev,
          isRecognizing: false,
          error: "ページ1の領域が見つかりません",
        }))
        return
      }

      // 答案画像パス取得（全生徒、ページ1のみフィルタ）
      const allAnswerImages = await queryClient.fetchQuery(
        studentAnswerImagesQuery(examId)
      )

      const page1ExamPageId = page1Regions[0]?.examPage?.id
      const answerImages = allAnswerImages.filter(
        (answerImage) => answerImage.examPageId === page1ExamPageId
      )

      if (answerImages.length === 0) {
        setState((prev) => ({
          ...prev,
          isRecognizing: false,
          error: "答案画像が見つかりません",
        }))
        return
      }

      // 画像パス（DB相対パス）を収集 — メインプロセス側で絶対パスに解決
      const imagePaths = answerImages.map((answerImage) => ({
        path: answerImage.imagePath,
        examStudentId: answerImage.examStudentId,
        studentName: `${answerImage.examStudent.student.lastName} ${answerImage.examStudent.student.firstName}`,
      }))

      // 6. バッチ認識実行
      // CropRegion座標 + OMR設定からComputedCellを構築
      const cells = buildCellsFromRegions(page1Regions, configs, cellConfigs)

      const results = await batchRecognizeOmr({
        imagePaths,
        cells,
        cellConfigs,
        expectedCorners,
        params: recognitionParams,
        pageIndex: 0,
      })

      // 7. 配点マップ構築
      const pointsMap = pointsMapOf(page1Regions)
      const unorderedRegionIds = unorderedRegionIdsOf(page1Regions)

      // 隅のマーカーで問題のあった答案を、生徒を名指しで出す
      const studentNameOf = new Map(
        imagePaths.map((imagePath) => [
          imagePath.examStudentId,
          imagePath.studentName,
        ])
      )
      const markerFailedSheets: MarkerIssueSheet[] = results
        .filter((result) => !result.success)
        .map((result) => ({
          examStudentId: result.examStudentId,
          studentName:
            studentNameOf.get(result.examStudentId ?? "") ?? "（不明）",
          detail: result.error ?? "OMRマーカーを検出できませんでした",
        }))
      const markerEstimatedSheets: MarkerIssueSheet[] = results
        .filter((result) => result.success && result.estimatedCorner)
        .map((result) => ({
          examStudentId: result.examStudentId,
          studentName:
            studentNameOf.get(result.examStudentId ?? "") ?? "（不明）",
          detail: `${result.estimatedCorner} を推定`,
        }))
      const emptyResultSheets = results.filter(
        (result) => result.success && result.cellResults.length === 0
      )
      if (emptyResultSheets.length > 0) {
        console.warn(
          `OMR: ${emptyResultSheets.length}/${results.length} 枚でセル認識結果が空`,
          { cellCount: cells.length, configKeys: Object.keys(cellConfigs) }
        )
      }

      // 塗りつぶし閾値を分布から算出。ユーザーが明示した上書き値があればそれを優先し、
      // 算出できなければ既定値のままにする
      const recommended = recommendAreaThreshold(results)
      const initialAreaThreshold =
        configs[0].areaThreshold ?? recommended ?? DEFAULT_AREA_THRESHOLD
      const initialConfidenceThreshold =
        recognitionParams.confidenceThreshold ?? DEFAULT_CONFIDENCE_THRESHOLD

      // 消し跡の棄却基準も答案群の濃さ分布から決める
      const minInkDarkness = recommendMinInkDarkness(
        results,
        initialAreaThreshold
      )

      const { updatedSheetResults, scoreEntries, summary } =
        reevaluateWithThreshold({
          sheetResults: results,
          omrConfigs: configs,
          pointsMap,
          unorderedRegionIds,
          areaThreshold: initialAreaThreshold,
          confidenceThreshold: initialConfidenceThreshold,
          minInkDarkness,
        })

      setState((prev) => ({
        ...prev,
        isRecognizing: false,
        sheetResults: updatedSheetResults,
        originalSheetResults: results,
        scoreEntries,
        summary,
        pointsMap,
        unorderedRegionIds,
        areaThreshold: initialAreaThreshold,
        confidenceThreshold: initialConfidenceThreshold,
        recommendedAreaThreshold: recommended,
        minInkDarkness,
        markerFailedSheets,
        markerEstimatedSheets,
      }))
    } catch (error) {
      setState((prev) => ({
        ...prev,
        isRecognizing: false,
        error: error instanceof Error ? error.message : "OMR認識に失敗しました",
      }))
    }
  }, [examId, queryClient])

  /**
   * 採点結果をQuestionScoreに反映
   */
  const applyScores = useCallback(
    async (userId: string) => {
      setState((prev) => ({ ...prev, isApplying: true, error: null }))
      try {
        // 形は書き込みの口が決める（画面側で payload の型を手写ししない）
        const entries: Parameters<typeof batchUpdateQuestionScores>[0] = []

        for (const [examStudentId, scoreEntries] of state.scoreEntries) {
          for (const entry of scoreEntries) {
            entries.push({
              examStudentId,
              cropRegionId: entry.cropRegionId!,
              status: entry.status,
              partialScore: entry.status === "partial" ? entry.score : null,
              userId,
            })
          }
        }

        if (entries.length === 0) {
          setState((prev) => ({
            ...prev,
            isApplying: false,
            error: "反映する採点データがありません",
          }))
          return false
        }

        await batchUpdateQuestionScores(entries)
        setState((prev) => ({ ...prev, isApplying: false }))
        return true
      } catch (error) {
        setState((prev) => ({
          ...prev,
          isApplying: false,
          error:
            error instanceof Error ? error.message : "採点反映に失敗しました",
        }))
        return false
      }
    },
    [batchUpdateQuestionScores, state.scoreEntries]
  )

  /** areaThresholdを変更し、キャッシュ済みfillRatiosから即座に再判定 */
  const updateAreaThreshold = useCallback(
    (newThreshold: number) => {
      if (state.originalSheetResults.length === 0) return
      // 塗りつぶし閾値が変われば濃さ判定の母集団も変わるので引き直す
      const minInkDarkness = recommendMinInkDarkness(
        state.originalSheetResults,
        newThreshold
      )
      const { updatedSheetResults, scoreEntries, summary } =
        reevaluateWithThreshold({
          sheetResults: state.originalSheetResults,
          omrConfigs,
          pointsMap: state.pointsMap,
          unorderedRegionIds: state.unorderedRegionIds,
          areaThreshold: newThreshold,
          confidenceThreshold: state.confidenceThreshold,
          minInkDarkness,
        })
      setState((prev) => ({
        ...prev,
        areaThreshold: newThreshold,
        sheetResults: updatedSheetResults,
        scoreEntries,
        summary,
        minInkDarkness,
      }))
    },
    [
      omrConfigs,
      state.originalSheetResults,
      state.pointsMap,
      state.unorderedRegionIds,
      state.confidenceThreshold,
    ]
  )

  /** confidenceThresholdを変更し、即座に再判定 */
  const updateConfidenceThreshold = useCallback(
    (newThreshold: number) => {
      if (state.originalSheetResults.length === 0) return
      const { updatedSheetResults, scoreEntries, summary } =
        reevaluateWithThreshold({
          sheetResults: state.originalSheetResults,
          omrConfigs,
          pointsMap: state.pointsMap,
          unorderedRegionIds: state.unorderedRegionIds,
          areaThreshold: state.areaThreshold,
          confidenceThreshold: newThreshold,
          minInkDarkness: state.minInkDarkness,
        })
      setState((prev) => ({
        ...prev,
        confidenceThreshold: newThreshold,
        sheetResults: updatedSheetResults,
        scoreEntries,
        summary,
      }))
    },
    [
      omrConfigs,
      state.originalSheetResults,
      state.pointsMap,
      state.unorderedRegionIds,
      state.areaThreshold,
      state.minInkDarkness,
    ]
  )

  /** 推奨areaThresholdを適用 */
  const applyRecommendedThreshold = useCallback(() => {
    if (state.recommendedAreaThreshold != null) {
      updateAreaThreshold(state.recommendedAreaThreshold)
    }
  }, [state.recommendedAreaThreshold, updateAreaThreshold])

  return {
    ...state,
    hasOmrConfigs: omrConfigs.length > 0,
    runRecognition,
    applyScores,
    updateAreaThreshold,
    updateConfidenceThreshold,
    applyRecommendedThreshold,
  }
}
