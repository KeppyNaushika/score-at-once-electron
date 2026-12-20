"use client"

import { useMutation } from "@tanstack/react-query"
import { SquareDashedMousePointer } from "lucide-react"
import { useCallback } from "react"

import {
  VegaNonReactAriaTable,
  VegaNonReactAriaTableBody,
  VegaNonReactAriaTableHead,
  VegaNonReactAriaTableHeader,
  VegaNonReactAriaTableRow,
} from "@/components/common/VegaNonReactAriaTable"
import { RegionTableRow } from "@/components/exams/03-region-info/components/RegionTableRow"
import { useDragAndDrop } from "@/components/exams/03-region-info/hooks/useDragAndDrop"
import { useKeyboardNavigation } from "@/components/exams/03-region-info/hooks/useKeyboardNavigation"
import { useRegionPointsRecalculation } from "@/components/exams/03-region-info/hooks/useRegionPointsRecalculation"
import {
  readPointsInput,
  recalculatesRubricScores,
} from "@/components/exams/03-region-info/utils/regionPoints"
import { CropRegionDeleteConfirmModal } from "@/components/exams/shared/CropRegionDeleteConfirmModal"
import { useDialogTarget } from "@/hooks/useDialogTarget"
import { useEditingText } from "@/hooks/useEditingText"
import type { CropRegionRow } from "@/queries/cropRegion"
import {
  deleteCropRegionMutation,
  updateCropRegionMutation,
  updateCropRegionOrdersMutation,
} from "@/queries/cropRegion"
import type { CropRegionOmrConfigWithOptions } from "@/types/omr.types"

type RegionDetailsTableProps = {
  examId: string
  regions: CropRegionRow[]
  disabled?: boolean
  /** 選択中の採点領域。**添字ではなく id で持つ**（取り直しで並びが変わるため） */
  selectedCropRegionId: string | null
  onSelectCropRegion: (cropRegionId: string | null) => void
  getOmrConfig: (cropRegionId: string) => CropRegionOmrConfigWithOptions | null
  onOmrSave: (data: {
    cropRegionId: string
    type: "choice"
    numChoices?: number | null
    choiceLayout?: string | null
    choiceOptions?: Array<{
      choiceIndex: number
      label: string
      isCorrect: boolean
    }>
  }) => Promise<boolean>
  onOmrDelete: (cropRegionId: string) => Promise<boolean>
}

const RegionDetailsTable = ({
  examId,
  regions,
  disabled = false,
  selectedCropRegionId,
  onSelectCropRegion,
  getOmrConfig,
  onOmrSave,
  onOmrDelete,
}: RegionDetailsTableProps) => {
  // 消す相手は id で覚える。添字で覚えると、モーダルを開いてから確定するまでに
  // 取り直しが挟まったとき**別の領域を消す**
  const cropRegionDeletion = useDialogTarget<string>()

  // 1打鍵ごとに書くので、打鍵と取り直しが競り合う。入力中の文字は手元に持つ
  const { textOf, remember, forgetField, forget } = useEditingText()
  const updateCropRegion = useMutation(updateCropRegionMutation(examId))
  const deleteCropRegion = useMutation(deleteCropRegionMutation(examId))
  const updateCropRegionOrders = useMutation(
    updateCropRegionOrdersMutation(examId)
  )
  const { recalculateForPoints } = useRegionPointsRecalculation(examId)

  /** 並べ替え。順番は行の並びそのものなので、全行の orderIndex を振り直す */
  const handleReorder = useCallback(
    (reordered: CropRegionRow[]) => {
      updateCropRegionOrders.mutate(
        reordered.map((region, index) => ({
          id: region.id,
          orderIndex: index,
        }))
      )
    },
    [updateCropRegionOrders]
  )

  // 表は全ページの領域を統一順序で出す（ページで絞らない）
  const { handleKeyDown, handleCompositionStart, handleCompositionEnd } =
    useKeyboardNavigation({ regions })
  const {
    dragState,
    handleDragStart,
    handleDragOver,
    handleDragLeave,
    handleDrop,
    handleDragEnd,
  } = useDragAndDrop({ regions, onReorder: handleReorder })

  const handleRegionChange = (
    cropRegionId: string,
    field: string,
    value: string | number | null
  ) => {
    const text = value === null ? "" : String(value)
    remember(cropRegionId, field, text)

    if (field !== "points") {
      updateCropRegion.mutate({ id: cropRegionId, data: { [field]: value } })
      return
    }

    const cropRegion = regions.find((region) => region.id === cropRegionId)
    if (!cropRegion) return
    // 配点だけ数値。空欄は（直接採点なら）「未設定」なので null へ倒す。
    // 数にできない途中（`-` など）は書かない。次の打鍵で確定する
    const pointsInput = readPointsInput(text, cropRegion.scoringMethod)
    if (pointsInput.kind === "incomplete") return
    const pointsWrite = updateCropRegion.mutateAsync({
      id: cropRegionId,
      data: { points: pointsInput.points },
    })
    if (!recalculatesRubricScores(cropRegion.scoringMethod)) {
      // 失敗の通知は MutationCache の後始末が担う
      pointsWrite.catch(() => {})
      return
    }
    // 減点・加点方式は配点が点の計算に入るので、全採点者の点をこの配点で計算し直す（§4-6）
    void recalculateForPoints(cropRegionId, pointsInput.points, pointsWrite)
  }

  const handleDeleteRegion = (cropRegionId: string) => {
    cropRegionDeletion.openWith(cropRegionId)
  }

  const confirmDeleteRegion = async () => {
    const cropRegionId = cropRegionDeletion.target
    if (cropRegionId === null) return

    try {
      forget(cropRegionId)
      await deleteCropRegion.mutateAsync(cropRegionId)

      // 消した分だけ後ろが繰り上がるので、残りの並び順を振り直す
      const remaining = regions.filter((region) => region.id !== cropRegionId)
      if (remaining.length > 0) handleReorder(remaining)
    } catch (error) {
      console.error("Error deleting layout region:", error)
      // エラーが発生した場合はモーダルは閉じるが、データは削除しない
    } finally {
      // 選択は id で持っているので、消えた領域を指したままでもどこも光らない。
      // 添字のときのような「後ろの領域へ選択がずれる」直しは要らない
      cropRegionDeletion.close()
    }
  }

  if (regions.length === 0) {
    return (
      <div className="p-8 text-center">
        <SquareDashedMousePointer className="mx-auto mb-4 h-12 w-12 text-muted-foreground/70" />
        {/*
          表はページで絞らないので「このページに領域がありません」は嘘になる
          （出るのは試験ぜんぶで領域が0件のときだけ）。1つの言い方に寄せる
        */}
        <h3 className="mb-2 text-lg font-medium">領域を作成してください</h3>
        <p className="text-muted-foreground">
          前のステップに戻って、模範解答上で領域を作成してください。
        </p>
      </div>
    )
  }

  return (
    <div className="h-full overflow-auto p-6">
      {/*
        スクロールはこの外側の箱が持つ（縦も横も）。Table の既定の包みは
        overflow-auto なので、そのままだと横スクロールだけが表の直下へ移る
      */}
      <VegaNonReactAriaTable
        className="border-collapse border border-border text-base"
        wrapperClassName="overflow-visible"
      >
        <VegaNonReactAriaTableHeader>
          <VegaNonReactAriaTableRow className="bg-muted/50 hover:bg-muted/50">
            <VegaNonReactAriaTableHead className="h-auto w-8 border border-border bg-transparent px-2 py-1"></VegaNonReactAriaTableHead>
            <VegaNonReactAriaTableHead className="h-auto w-16 border border-border bg-transparent px-2 py-1">
              #
            </VegaNonReactAriaTableHead>
            <VegaNonReactAriaTableHead className="h-auto w-16 border border-border bg-transparent px-2 py-1">
              ページ
            </VegaNonReactAriaTableHead>
            <VegaNonReactAriaTableHead className="h-auto w-36 border border-border bg-transparent px-2 py-1">
              種類
            </VegaNonReactAriaTableHead>
            <VegaNonReactAriaTableHead className="h-auto w-40 border border-border bg-transparent px-2 py-1">
              ラベル
            </VegaNonReactAriaTableHead>
            <VegaNonReactAriaTableHead className="h-auto w-24 border border-border bg-transparent px-2 py-1">
              配点
            </VegaNonReactAriaTableHead>
            <VegaNonReactAriaTableHead className="h-auto w-32 border border-border bg-transparent px-2 py-1">
              採点方式
            </VegaNonReactAriaTableHead>
            <VegaNonReactAriaTableHead className="h-auto w-16 border border-border bg-transparent px-2 py-1 text-center">
              OMR
            </VegaNonReactAriaTableHead>
            <VegaNonReactAriaTableHead className="h-auto w-20 border border-border bg-transparent px-2 py-1 text-center">
              操作
            </VegaNonReactAriaTableHead>
          </VegaNonReactAriaTableRow>
        </VegaNonReactAriaTableHeader>
        <VegaNonReactAriaTableBody>
          {regions.map((region, globalIndex) => {
            const isSelected = selectedCropRegionId === region.id
            const isDragged = dragState.draggedIndex === globalIndex
            const isDraggedOver = dragState.dragOverIndex === globalIndex

            return (
              <RegionTableRow
                key={region.id}
                examId={examId}
                region={region}
                globalIndex={globalIndex}
                isSelected={isSelected}
                isDragged={isDragged}
                isDraggedOver={isDraggedOver}
                disabled={disabled}
                omrConfig={getOmrConfig(region.id)}
                onOmrSave={onOmrSave}
                onOmrDelete={onOmrDelete}
                textOf={textOf}
                onRegionChange={handleRegionChange}
                onRegionBlur={forgetField}
                onKeyDown={handleKeyDown}
                onCompositionStart={handleCompositionStart}
                onCompositionEnd={handleCompositionEnd}
                onDelete={handleDeleteRegion}
                onSelect={onSelectCropRegion}
                onDragStart={handleDragStart}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onDragEnd={handleDragEnd}
              />
            )
          })}
        </VegaNonReactAriaTableBody>
      </VegaNonReactAriaTable>

      <CropRegionDeleteConfirmModal
        isOpen={cropRegionDeletion.isOpen}
        examId={examId}
        cropRegionId={cropRegionDeletion.target}
        onClose={cropRegionDeletion.close}
        onConfirm={confirmDeleteRegion}
      />
    </div>
  )
}

export default RegionDetailsTable
