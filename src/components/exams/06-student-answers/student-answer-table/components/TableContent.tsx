import type { ExamPage } from "@prisma/client"
import { Ban, X } from "lucide-react"
import { Pressable } from "react-aria-components"

import {
  VegaNonReactAriaTable,
  VegaNonReactAriaTableBody,
  VegaNonReactAriaTableHead,
  VegaNonReactAriaTableHeader,
  VegaNonReactAriaTableRow,
} from "@/components/common/VegaNonReactAriaTable"
import {
  CellActionContextMenu,
  CellActionMenuButton,
  type CellMenuAction,
} from "@/components/exams/06-student-answers/student-answer-table/components/CellActionMenu"
import { FilePreviewCell } from "@/components/exams/06-student-answers/student-answer-table/components/FilePreviewCell"
import type {
  AnswerTableRow,
  ExtendedDisabledState,
  FilePreviewSource,
  PreviewMode,
} from "@/components/exams/06-student-answers/student-answer-table/types"
import type { DisabledReason } from "@/components/exams/06-student-answers/student-answer-table/types"
import type {
  CellColumn,
  CellLookup,
  CellRow,
} from "@/components/exams/06-student-answers/student-answer-table/utils/tableDataUtils"
import { lookupHasCell } from "@/components/exams/06-student-answers/student-answer-table/utils/tableDataUtils"
import type { AnswerImageIdentity } from "@/components/exams/06-student-answers/types"
import { ContextMenuTrigger } from "@/components/ui/context-menu"
import type { ConfirmedDeletionCount } from "@/types/deletionConfirmation.types"
import type { StudentAnswerDatasetExamStudent } from "@/types/prismaExtensions"

// ============================================================================
// セルの DnD ラッパーはスロット（render prop）で外から注入する。
// 表本体（TableContent）は @dnd-kit も sortable/droppable セルも import せず、
// グリッドのレイアウトとセル中身の描画（プレビュー・空・無効理由）だけを担う。
// 行は AnswerTableRow が持つ ExamStudent 実体、列は各マスが持つ ExamPage 実体で回す
// （添字で別配列と突き合わせない）。表示値（pageNumber・氏名・プレビュー）は行・列の実体と
// fileDisplayById から導出する。
// ============================================================================

/** ファイルセル（答案あり）のラッパーへ渡す情報。children は FilePreviewCell。
 * 生徒・ページは Prisma 構造（StudentAnswerDatasetExamStudent / ExamPage 実体）のまま渡す。 */
export interface FileCellSlotProps {
  fileId: string
  examStudent: StudentAnswerDatasetExamStudent
  examPage: ExamPage
  isDragDisabled: boolean
  isFileDisabled: boolean
  onTogglePosition: () => void
  onToggleFileDisabled: () => void
  /** 削除の実行。利用者に見せた件数を添えて渡す */
  onDelete: (confirmedCounts: ConfirmedDeletionCount[]) => Promise<void>
  children: React.ReactNode
}

/** 空セル・無効セルのラッパーへ渡す情報（中身の描画もラッパー側が行う）。 */
export interface EmptyCellSlotProps {
  examStudent: StudentAnswerDatasetExamStudent
  examPage: ExamPage
  isPositionDisabled: boolean
  hasExistingAnswer: boolean
  disabledReason?: DisabledReason
  onTogglePosition: () => void
}

/** 行・列をまとめて無効化する操作。upload でのみ提供され、有無がメニューの表示可否になる。 */
export interface BulkDisablingHandlers {
  disableRowsExcept: (keptExamStudentId: string) => void
  disableColsExcept: (keptExamPageId: string) => void
  enableAllRows: () => void
  enableAllCols: () => void
}

interface TableContentProps {
  // 行（ExamStudent 実体）とマス（ExamPage 実体を同梱）。列ヘッダーだけは examPages で描く。
  tableRows: AnswerTableRow<AnswerImageIdentity>[]
  examPages: ExamPage[]
  disabledState: ExtendedDisabledState
  mode: "upload" | "view"
  previewMode: PreviewMode
  nameRegionExamPageIds: Set<string>
  cellsWithExistingAnswers: CellLookup
  allowOverwrite: boolean
  affectedCells?: Set<string>
  imageLoadStates?: Record<string, "pending" | "loading" | "loaded" | "error">
  correctingFileIds?: Set<string>
  // fileId → 表示ソース（プレビュー・パス・氏名・補正）。同定と分離した表示専用の派生。
  fileDisplayById: Map<string, FilePreviewSource>
  drawNameRegionCanvas: (
    previewUrl: string | null,
    examPageId: string | null
  ) => Promise<string | null>
  toggleRowDisabled: (examStudentId: string) => void
  toggleColDisabled: (examPageId: string) => void
  // 行・列の一括無効化（upload のみ。view は行・列無効が配置に効かないので渡さない）
  bulkDisabling?: BulkDisablingHandlers
  toggleCellDisabled: (examStudent: CellRow, examPage: CellColumn) => void
  toggleFileDisabled: (fileId: string) => void
  onDeleteAnswerSheet?: (
    fileId: string,
    confirmedCounts: ConfirmedDeletionCount[]
  ) => Promise<void>
  // DnD ラッパー（モード別に注入）
  renderFileCell: (props: FileCellSlotProps) => React.ReactNode
  renderEmptyCell: (props: EmptyCellSlotProps) => React.ReactNode
}

export function TableContent({
  tableRows,
  examPages,
  disabledState,
  mode,
  previewMode,
  nameRegionExamPageIds,
  cellsWithExistingAnswers,
  allowOverwrite,
  affectedCells,
  imageLoadStates = {},
  correctingFileIds,
  fileDisplayById,
  drawNameRegionCanvas,
  toggleRowDisabled,
  toggleColDisabled,
  bulkDisabling,
  toggleCellDisabled,
  toggleFileDisabled,
  onDeleteAnswerSheet,
  renderFileCell,
  renderEmptyCell,
}: TableContentProps) {
  return (
    <VegaNonReactAriaTable>
      <VegaNonReactAriaTableHeader>
        <VegaNonReactAriaTableRow>
          {/* 生徒名列ヘッダー */}
          <VegaNonReactAriaTableHead className="w-32 border text-center">
            生徒名
          </VegaNonReactAriaTableHead>
          {/* ページ列ヘッダー（列＝ExamPage 実体） */}
          {examPages.map((examPage) => (
            <VegaNonReactAriaTableHead
              key={examPage.id}
              className={`w-32 border text-center ${
                mode === "upload" ? "cursor-pointer" : ""
              } ${
                disabledState.cols.includes(examPage.id)
                  ? "bg-gray-200"
                  : "bg-white"
              }`}
              onClick={
                mode === "upload"
                  ? () => toggleColDisabled(examPage.id)
                  : undefined
              }
            >
              <BulkDisablingMenu
                onToggle={() => {
                  if (mode === "upload") toggleColDisabled(examPage.id)
                }}
                menuLabel={`ページ ${examPage.pageNumber} の列の操作`}
                menuItems={
                  bulkDisabling && [
                    {
                      id: "disable-cols-except",
                      icon: <Ban />,
                      label: "この列以外を無効",
                      onAction: () =>
                        bulkDisabling.disableColsExcept(examPage.id),
                    },
                    {
                      id: "enable-all-cols",
                      icon: <X />,
                      label: "列の無効をすべて解除",
                      onAction: bulkDisabling.enableAllCols,
                    },
                  ]
                }
              >
                <div>ページ {examPage.pageNumber}</div>
              </BulkDisablingMenu>
            </VegaNonReactAriaTableHead>
          ))}
        </VegaNonReactAriaTableRow>
      </VegaNonReactAriaTableHeader>
      <VegaNonReactAriaTableBody>
        {tableRows.map(({ examStudent, cells }) => (
          <VegaNonReactAriaTableRow key={examStudent.id}>
            {/* 生徒名セル */}
            <VegaNonReactAriaTableHead
              className={`border text-center ${
                mode === "upload" ? "cursor-pointer" : ""
              } ${
                disabledState.rows.includes(examStudent.id)
                  ? "bg-gray-200"
                  : "bg-white"
              }`}
              onClick={
                mode === "upload"
                  ? () => toggleRowDisabled(examStudent.id)
                  : undefined
              }
            >
              <BulkDisablingMenu
                onToggle={() => {
                  if (mode === "upload") toggleRowDisabled(examStudent.id)
                }}
                menuLabel={`${examStudent.student.lastName} ${examStudent.student.firstName} の行の操作`}
                menuItems={
                  bulkDisabling && [
                    {
                      id: "disable-rows-except",
                      icon: <Ban />,
                      label: "この行以外を無効",
                      onAction: () =>
                        bulkDisabling.disableRowsExcept(examStudent.id),
                    },
                    {
                      id: "enable-all-rows",
                      icon: <X />,
                      label: "行の無効を解除（欠席を除く）",
                      onAction: bulkDisabling.enableAllRows,
                    },
                  ]
                }
              >
                <div className="px-2 py-1">
                  <div className="text-sm font-medium">
                    {examStudent.student.lastName}{" "}
                    {examStudent.student.firstName}
                  </div>
                  <div className="text-xs text-gray-500">
                    {examStudent.student.studentNumber}
                  </div>
                </div>
              </BulkDisablingMenu>
            </VegaNonReactAriaTableHead>

            {/* ファイルセル */}
            {cells.map((cellData) => {
              // 列（ExamPage 実体）はマス自身が持つ。行の実体は上の分割代入から使う。
              const examPage = cellData.examPage

              if (cellData.type === "disabled" || cellData.type === "empty") {
                // 既存答案があるか（オーバーレイ用・upload のみ）
                const hasExistingAnswerForEmpty =
                  mode === "upload" &&
                  lookupHasCell(cellsWithExistingAnswers, examStudent, examPage)

                return (
                  <ClientCell key={examPage.id}>
                    {renderEmptyCell({
                      examStudent,
                      examPage,
                      isPositionDisabled: cellData.type === "disabled",
                      hasExistingAnswer: hasExistingAnswerForEmpty,
                      disabledReason: cellData.disabledReason,
                      onTogglePosition: () =>
                        toggleCellDisabled(examStudent, examPage),
                    })}
                  </ClientCell>
                )
              }

              // ファイルセル
              const file = cellData.file!
              const isFileDisabled = disabledState.files.has(file.id)
              const hasExistingAnswer =
                mode === "upload" &&
                lookupHasCell(cellsWithExistingAnswers, examStudent, examPage)
              // 上書き無効時で既存答案がある場合はドラッグ無効
              const isDragDisabledByOverwrite =
                hasExistingAnswer && !allowOverwrite

              const display = fileDisplayById.get(file.id)

              return (
                <ClientCell key={file.id}>
                  {renderFileCell({
                    fileId: file.id,
                    examStudent,
                    examPage,
                    isDragDisabled: isDragDisabledByOverwrite,
                    isFileDisabled,
                    onTogglePosition: () =>
                      toggleCellDisabled(examStudent, examPage),
                    onToggleFileDisabled: () => toggleFileDisabled(file.id),
                    onDelete: async (confirmedCounts) =>
                      await onDeleteAnswerSheet?.(file.id, confirmedCounts),
                    children: (
                      <FilePreviewCell
                        previewUrl={display?.previewUrl}
                        imagePath={display?.imagePath}
                        altName={
                          display?.altName ??
                          `${examStudent.student.lastName} ${examStudent.student.firstName}`
                        }
                        examPageId={examPage.id}
                        previewMode={previewMode}
                        isFileDisabled={isFileDisabled}
                        nameRegionAvailable={nameRegionExamPageIds.has(
                          examPage.id
                        )}
                        drawNameRegionCanvas={drawNameRegionCanvas}
                        imageLoadState={imageLoadStates[file.id]}
                        correctionStatus={display?.correctionStatus}
                        correctionError={display?.correctionError}
                        isPendingChange={affectedCells?.has(file.id) || false}
                        hasExistingAnswer={hasExistingAnswer}
                        allowOverwrite={allowOverwrite}
                        isCorrecting={correctingFileIds?.has(file.id) || false}
                      />
                    ),
                  })}
                </ClientCell>
              )
            })}
          </VegaNonReactAriaTableRow>
        ))}
      </VegaNonReactAriaTableBody>
    </VegaNonReactAriaTable>
  )
}

/**
 * 行・列の見出しの中身。一括無効化の操作があれば、右クリックと横の「…」のボタンでメニューを出す。
 *
 * react-aria の Pressable は押下のクリックを親へ伝えないので、見出しの切り替え
 * （親の th の onClick）は中身の onPress からも呼ぶ。「…」のボタンの押下も親へ伝わらないので、
 * 押しても見出しの切り替えは起きない。
 */
function BulkDisablingMenu({
  onToggle,
  menuLabel,
  menuItems,
  children,
}: {
  onToggle: () => void
  /** 「…」のボタンの名前（どの行・列の操作か） */
  menuLabel: string
  menuItems: CellMenuAction[] | undefined
  children: React.ReactNode
}) {
  if (!menuItems) return children
  return (
    <div className="flex items-center justify-center gap-0.5">
      <ContextMenuTrigger>
        <Pressable onPress={onToggle}>
          <div role="button" tabIndex={0} className="outline-none">
            {children}
          </div>
        </Pressable>
        <CellActionContextMenu actions={menuItems} />
      </ContextMenuTrigger>
      {/* 右クリックを知らなくても、タッチでもキーボードでも同じ項目を開けるようにする */}
      <CellActionMenuButton
        label={menuLabel}
        actions={menuItems}
        className="size-5 shrink-0"
      />
    </div>
  )
}

// スロットが返すセル（TableCell）をそのまま行に並べるための素通しラッパー。
// renderFileCell/renderEmptyCell は <TableCell> を返すため、ここでは Fragment で受ける。
function ClientCell({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}
