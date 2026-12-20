"use client"

import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  type DragStartEvent,
  type SensorDescriptor,
  type SensorOptions,
} from "@dnd-kit/core"
import { rectSortingStrategy, SortableContext } from "@dnd-kit/sortable"
import type { ExamPage } from "@prisma/client"
import { FileImage } from "lucide-react"

import { DraggableAnswerCell } from "@/components/exams/06-student-answers/student-answer-table/components/DraggableAnswerCell"
import { EmptyTableCell } from "@/components/exams/06-student-answers/student-answer-table/components/EmptyTableCell"
import { OrphanAnswerCard } from "@/components/exams/06-student-answers/student-answer-table/components/OrphanAnswerCard"
import { SortableTableCell } from "@/components/exams/06-student-answers/student-answer-table/components/SortableTableCell"
import {
  type BulkDisablingHandlers,
  type EmptyCellSlotProps,
  type FileCellSlotProps,
  TableContent,
} from "@/components/exams/06-student-answers/student-answer-table/components/TableContent"
import { TableDragOverlay } from "@/components/exams/06-student-answers/student-answer-table/components/TableDragOverlay"
import { TableHeader } from "@/components/exams/06-student-answers/student-answer-table/components/TableHeader"
import type {
  AnswerTableRow,
  ExtendedDisabledState,
  FilePreviewSource,
  PreviewMode,
} from "@/components/exams/06-student-answers/student-answer-table/types"
import type {
  CellColumn,
  CellLookup,
  CellRow,
} from "@/components/exams/06-student-answers/student-answer-table/utils/tableDataUtils"
import type {
  AnswerImageIdentity,
  PlacementStrategy,
} from "@/components/exams/06-student-answers/types"
import type { ConfirmedDeletionCount } from "@/types/deletionConfirmation.types"

interface AnswerTableShellProps {
  mode: "upload" | "view"

  // ヘッダー
  maxPages: number
  examPages: ExamPage[]
  enabledFilesCount: number
  trashFiles: Array<{ id: string; name: string; size?: number }>
  onFileRestore: (fileId: string) => void
  isUploading: boolean
  onUpload: () => void
  fileOrder: PlacementStrategy
  onFileOrderChange?: (order: PlacementStrategy) => void
  previewMode: PreviewMode
  onPreviewModeChange: (mode: PreviewMode) => void
  hasNameRegion: boolean
  allowOverwrite: boolean
  onAllowOverwriteChange: (allow: boolean) => void
  markerCorrectionEnabled?: boolean
  markerCorrectionAvailable?: boolean
  markerDiagnostics?: string
  onMarkerCorrectionChange?: (enabled: boolean) => void

  // DnD
  sensors: SensorDescriptor<SensorOptions>[]
  activeFile: AnswerImageIdentity | null
  sortableItemIds: string[]
  onDragStart: (event: DragStartEvent) => void
  onDragEnd: (event: DragEndEvent) => void

  // テーブルデータ（行に ExamStudent 実体、各マスに ExamPage 実体を同梱）
  tableRows: AnswerTableRow<AnswerImageIdentity>[]
  disabledState: ExtendedDisabledState
  nameRegionExamPageIds: Set<string>
  cellsWithExistingAnswers: CellLookup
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
  bulkDisabling?: BulkDisablingHandlers
  toggleCellDisabled: (examStudent: CellRow, examPage: CellColumn) => void
  toggleFileDisabled: (fileId: string) => void
  onDeleteAnswerSheet?: (
    fileId: string,
    confirmedCounts: ConfirmedDeletionCount[]
  ) => Promise<void>

  // 孤立答案（view のみ）
  orphanItems: AnswerImageIdentity[]

  // 氏名欄クリッピング用 canvas
  canvasRef: React.RefObject<HTMLCanvasElement | null>
}

/**
 * upload / view 共通の答案テーブル外枠（DndContext・ヘッダー・グリッド・
 * ドラッグオーバーレイ・孤立答案ストリップ・モーダル）。DnD の振る舞いはスロット
 * （renderFileCell / renderEmptyCell）で注入し、TableContent は DnD 非依存に保つ。
 */
export function AnswerTableShell({
  mode,
  maxPages,
  examPages,
  enabledFilesCount,
  trashFiles,
  onFileRestore,
  isUploading,
  onUpload,
  fileOrder,
  onFileOrderChange,
  previewMode,
  onPreviewModeChange,
  hasNameRegion,
  allowOverwrite,
  onAllowOverwriteChange,
  markerCorrectionEnabled,
  markerCorrectionAvailable,
  markerDiagnostics,
  onMarkerCorrectionChange,
  sensors,
  activeFile,
  sortableItemIds,
  onDragStart,
  onDragEnd,
  tableRows,
  disabledState,
  nameRegionExamPageIds,
  cellsWithExistingAnswers,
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
  orphanItems,
  canvasRef,
}: AnswerTableShellProps) {
  // 模範解答が存在しない場合
  if (maxPages === 0) {
    return (
      <div className="py-8 text-center text-gray-500">
        <FileImage className="mx-auto mb-4 h-12 w-12 text-gray-400" />
        <p className="text-lg">模範解答が登録されていません</p>
        <p className="text-sm">まず模範解答をアップロードしてください</p>
      </div>
    )
  }

  // upload の配置状況。マスの種類から数える（配置の実体である tableRows と同じ出どころ）。
  // 置けるマス＝手動無効化・上書きしない既存答案で塞がれていないマス。あふれた答案はどのマスにも
  // 載らないので「配置済み」に数えない。
  const uploadPlacement =
    mode === "upload"
      ? tableRows.reduce(
          (acc, { cells }) => {
            for (const cell of cells) {
              if (cell.type === "disabled") continue
              acc.placeableCellCount += 1
              if (cell.type === "file") acc.placedCount += 1
            }
            return acc
          },
          { placedCount: 0, placeableCellCount: 0 }
        )
      : undefined

  // upload でマスに置かれた答案のうち、OMR マーカー補正をスキップしたものの数。
  // 補正の結果は表示ソース（fileDisplayById）が持つ。置かれていない答案は送られないので数えない
  const markerCorrectionSkippedCount =
    mode === "upload"
      ? tableRows
          .flatMap(({ cells }) => cells)
          .filter(
            (cell) =>
              cell.type === "file" &&
              cell.file !== undefined &&
              fileDisplayById.get(cell.file.id)?.correctionStatus === "skipped"
          ).length
      : 0

  // 孤立答案のカード（表示ラベル付き）。孤立が無いときは Set も確保しない。
  // 分類は partitionAnswerItemsByPlacement（tableDataUtils）の配置可能規則に対応する
  // ——名簿外（除籍）か、列に無い examPageId（ページ削除）か。規則を増やす場合は両者を揃えること。
  const orphanCards =
    mode === "view" && orphanItems.length > 0
      ? (() => {
          const rosterExamStudentIds = new Set(
            tableRows.map((row) => row.examStudent.id)
          )
          return orphanItems.map((orphan) => ({
            orphan,
            reasonLabel:
              orphan.examStudentId &&
              rosterExamStudentIds.has(orphan.examStudentId)
                ? "ページ削除などで配置先の列がありません"
                : "配置先の生徒が名簿にありません",
          }))
        })()
      : []

  // ドラッグ中の答案の表示ソースと、その配置ページ（氏名欄クリップ用）を導出する。
  // ページは id で持つ（未配置・孤立は null。偽の番兵ページ番号は置かない）。
  const activeDisplay = activeFile
    ? (fileDisplayById.get(activeFile.id) ?? null)
    : null
  const activeExamPageId = activeFile?.examPageId ?? null

  // ファイルセルの DnD ラッパー（モード別に注入）:
  // - upload（方式A）: SortableTableCell（sortable による並べ替え）
  // - view（方式B）: DraggableAnswerCell（素の draggable＋マス droppable）。sortable を使わないので
  //   掴んでも他マスに reflow が起きず、単独移動／占有マスとの入れ替えだけが反映される。
  const renderFileCell = (slot: FileCellSlotProps) =>
    mode === "view" ? (
      <DraggableAnswerCell
        fileId={slot.fileId}
        examStudent={slot.examStudent}
        examPage={slot.examPage}
        onDelete={slot.onDelete}
      >
        {slot.children}
      </DraggableAnswerCell>
    ) : (
      <SortableTableCell
        id={slot.fileId}
        hasFile
        isPositionDisabled={slot.isDragDisabled}
        isFileDisabled={slot.isFileDisabled}
        onTogglePosition={slot.onTogglePosition}
        onToggleFileDisabled={slot.onToggleFileDisabled}
        fileId={slot.fileId}
      >
        {slot.children}
      </SortableTableCell>
    )

  // 空セル・無効セルの DnD ラッパー（view のみ droppable、upload は無効）
  const renderEmptyCell = (slot: EmptyCellSlotProps) => (
    <EmptyTableCell
      examStudent={slot.examStudent}
      examPage={slot.examPage}
      isPositionDisabled={slot.isPositionDisabled}
      isPendingChange={false}
      mode={mode}
      hasExistingAnswer={slot.hasExistingAnswer}
      allowOverwrite={allowOverwrite}
      disabledReason={slot.disabledReason}
      onTogglePosition={slot.onTogglePosition}
    />
  )

  // 表本体＋孤立答案枠。upload は SortableContext で包み、view はそのまま置く。
  const tableBody = (
    <>
      <TableContent
        tableRows={tableRows}
        examPages={examPages}
        disabledState={disabledState}
        mode={mode}
        previewMode={previewMode}
        nameRegionExamPageIds={nameRegionExamPageIds}
        cellsWithExistingAnswers={cellsWithExistingAnswers}
        allowOverwrite={allowOverwrite}
        affectedCells={affectedCells}
        imageLoadStates={imageLoadStates}
        correctingFileIds={correctingFileIds}
        fileDisplayById={fileDisplayById}
        drawNameRegionCanvas={drawNameRegionCanvas}
        toggleRowDisabled={toggleRowDisabled}
        toggleColDisabled={toggleColDisabled}
        bulkDisabling={bulkDisabling}
        toggleCellDisabled={toggleCellDisabled}
        toggleFileDisabled={toggleFileDisabled}
        onDeleteAnswerSheet={onDeleteAnswerSheet}
        renderFileCell={renderFileCell}
        renderEmptyCell={renderEmptyCell}
      />

      {/* 孤立答案（表のマスに配置できない答案）の救済枠（view のみ） */}
      {mode === "view" && orphanCards.length > 0 && (
        <div className="mt-4 rounded-md border-2 border-dashed border-amber-400 bg-amber-50 p-3">
          <div className="mb-2 text-sm font-medium text-amber-800">
            未配置の答案（{orphanCards.length}件）
            <span className="ml-2 font-normal text-amber-700">
              除籍・ページ数変更などでマスに置けない答案です。正しいマスへドラッグしてください。
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {orphanCards.map(({ orphan, reasonLabel }) => (
              <OrphanAnswerCard
                key={orphan.id}
                fileId={orphan.id}
                display={
                  fileDisplayById.get(orphan.id) ?? { altName: orphan.id }
                }
                reasonLabel={reasonLabel}
                previewMode={previewMode}
                drawNameRegionCanvas={drawNameRegionCanvas}
              />
            ))}
          </div>
        </div>
      )}
    </>
  )

  return (
    <div className="flex flex-col gap-4">
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
      >
        <div className="flex flex-col gap-4">
          <TableHeader
            maxPages={maxPages}
            enabledFilesCount={enabledFilesCount}
            uploadPlacement={uploadPlacement}
            trashFiles={trashFiles}
            onFileRestore={onFileRestore}
            isUploading={isUploading}
            mode={mode}
            onUpload={onUpload}
            fileOrder={fileOrder}
            onFileOrderChange={onFileOrderChange}
            previewMode={previewMode}
            onPreviewModeChange={onPreviewModeChange}
            hasNameRegion={hasNameRegion}
            allowOverwrite={allowOverwrite}
            onAllowOverwriteChange={onAllowOverwriteChange}
            markerCorrectionEnabled={markerCorrectionEnabled}
            markerCorrectionAvailable={markerCorrectionAvailable}
            markerDiagnostics={markerDiagnostics}
            markerCorrectionSkippedCount={markerCorrectionSkippedCount}
            onMarkerCorrectionChange={onMarkerCorrectionChange}
          />

          {/* isolate で表の重なりをこの中に閉じ込める。マスの強調表示（最大
              z-50）が上の sticky 見出しと競わないので、見出しの z を上げずに
              済み、ダイアログ（z-50）より前に出ることもない */}
          <div className="isolate min-h-96">
            {/* upload（方式A）だけ SortableContext で並べ替え文脈を張る。
                view（方式B）は素の droppable マス＋draggable 答案で構成し、
                sortable の reflow で周囲が動かないようにする。 */}
            {mode === "upload" ? (
              <SortableContext
                items={sortableItemIds}
                strategy={rectSortingStrategy}
              >
                {tableBody}
              </SortableContext>
            ) : (
              tableBody
            )}
          </div>
        </div>

        <TableDragOverlay
          activeDisplay={activeDisplay}
          examPageId={activeExamPageId}
          previewMode={previewMode}
          nameRegionAvailable={
            activeExamPageId
              ? nameRegionExamPageIds.has(activeExamPageId)
              : false
          }
          drawNameRegionCanvas={drawNameRegionCanvas}
        />
      </DndContext>

      {/* 氏名欄クリッピング用の隠しcanvas */}
      <canvas ref={canvasRef} className="hidden" width={0} height={0} />
    </div>
  )
}
