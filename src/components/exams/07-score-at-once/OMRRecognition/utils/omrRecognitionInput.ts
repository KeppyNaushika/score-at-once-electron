/**
 * OMR一括認識に渡す材料を、DBのOMR設定・採点領域・マーカー検出結果から組み立てる
 */
import type { CropRegionWithSubtotals } from "@/electron-src/lib/prisma/cropRegion"
import type { ComputedCell } from "@/types/answerSheetLayout.types"
import type {
  ComputedOMRBubble,
  CropRegionOmrConfigWithOptions,
  DetectedCornerMarker,
  MarkerDetectionResult,
  OMRCellConfig,
} from "@/types/omr.types"

type NormalizedPoint = { x: number; y: number }

/** 四隅の並び（TL, TR, BL, BR の順に揃える） */
const CORNER_ORDER: Record<DetectedCornerMarker["corner"], number> = {
  TL: 0,
  TR: 1,
  BL: 2,
  BR: 3,
}

/**
 * OMR設定（選択式のもの）から、マーク欄の行ごとの認識設定を作る。
 *
 * 鍵は行の id（`CropRegionOmrConfig.id`）。完答の枠は行を複数持つので、採点領域の id では
 * 行を区別できない。枠への集約は再評価（`reevaluateResults.ts`）で行う
 */
export function buildCellConfigs(
  configs: CropRegionOmrConfigWithOptions[]
): Record<string, OMRCellConfig> {
  const cellConfigs: Record<string, OMRCellConfig> = {}
  for (const omrConfig of configs) {
    if (omrConfig.type === "choice") {
      const labels = omrConfig.choiceOptions.map((option) => option.label)
      const correctAnswers = omrConfig.choiceOptions
        .filter((option) => option.isCorrect)
        .map((option) => option.choiceIndex)
      cellConfigs[omrConfig.id] = {
        type: "choice",
        numChoices: omrConfig.numChoices ?? labels.length,
        labels,
        correctAnswers,
        layout:
          (omrConfig.choiceLayout as "horizontal" | "vertical") ?? "horizontal",
      }
    }
  }
  return cellConfigs
}

/** 模範解答で検出したマーカーの中心を、0-1正規化座標の四隅（TL, TR, BL, BR）にする */
export function expectedCornersOf(
  markerDetection: MarkerDetectionResult
): [NormalizedPoint, NormalizedPoint, NormalizedPoint, NormalizedPoint] {
  return markerDetection.markers
    .sort(
      (markerA, markerB) =>
        CORNER_ORDER[markerA.corner] - CORNER_ORDER[markerB.corner]
    )
    .map((marker) => ({
      x: marker.centerX / markerDetection.imageWidth,
      y: marker.centerY / markerDetection.imageHeight,
    })) as [NormalizedPoint, NormalizedPoint, NormalizedPoint, NormalizedPoint]
}

/** 順不同の採点領域の id（完答の枠で、行の答えの順序を問わないもの） */
export function unorderedRegionIdsOf(
  regions: CropRegionWithSubtotals[]
): string[] {
  return regions
    .filter((region) => region.omrRowsUnordered)
    .map((region) => region.id)
}

/** 配点マップ（cropRegionId → points。配点の無い領域は載せない） */
export function pointsMapOf(
  regions: CropRegionWithSubtotals[]
): Record<string, number> {
  const pointsMap: Record<string, number> = {}
  for (const region of regions) {
    if (region.points != null) {
      pointsMap[region.id] = region.points
    }
  }
  return pointsMap
}

/**
 * CropRegion座標 + OMR設定からComputedCellを構築
 * DBの正規化座標（0-1）を直接使用し、バブル/数字欄の位置を計算する
 */
export function buildCellsFromRegions(
  regions: CropRegionWithSubtotals[],
  configs: CropRegionOmrConfigWithOptions[],
  cellConfigs: Record<string, OMRCellConfig>
): ComputedCell[] {
  const cells: ComputedCell[] = []

  for (const omrConfig of configs) {
    const region = regions.find(
      (candidateRegion) => candidateRegion.id === omrConfig.cropRegionId
    )
    if (!region) continue

    const config = cellConfigs[omrConfig.id]
    if (!config) continue

    const regionRows = configs
      .filter((rowConfig) => rowConfig.cropRegionId === region.id)
      .sort((rowA, rowB) => rowA.order - rowB.order)
    const rowIndex = regionRows.findIndex(
      (rowConfig) => rowConfig.id === omrConfig.id
    )

    const cell: ComputedCell = {
      questionPath: [],
      x: 0,
      y: 0,
      width: 0,
      height: 0,
      normalizedX: region.x,
      normalizedY: region.y,
      normalizedW: region.width,
      normalizedH: region.height,
      label: omrConfig.id,
      points: region.points ?? 0,
      cellType: "answer",
      pageIndex: 0,
      textElements: [],
    }

    if (config.type === "choice") {
      // DB保存済みバブル位置を優先、なければ推定計算にフォールバック
      const hasSavedPositions = omrConfig.choiceOptions.some(
        (option) => option.normalizedCx != null
      )
      if (hasSavedPositions) {
        cell.omrBubbles = omrConfig.choiceOptions
          .filter((option) => option.normalizedCx != null)
          .map((option) => ({
            normalizedCx: option.normalizedCx!,
            normalizedCy: option.normalizedCy!,
            normalizedWidth: option.normalizedWidth!,
            normalizedHeight: option.normalizedHeight!,
            choiceIndex: option.choiceIndex,
            label: option.label,
            isCorrectAnswer: option.isCorrect,
          }))
      } else {
        cell.omrBubbles = computeBubblesInBox(
          rowBandOf(region, config.layout, rowIndex, regionRows.length),
          config
        )
      }
    }

    cells.push(cell)
  }

  return cells
}

/** 正規化座標（0-1）の矩形 */
interface NormalizedBox {
  x: number
  y: number
  width: number
  height: number
}

/**
 * 採点領域を行の数で等分した、その行の帯。
 *
 * 横並びの行（選択肢が左右に並ぶ）は上下に積み、縦並びの行は左右に並べる。
 * 行が1つなら領域そのもの
 */
function rowBandOf(
  region: NormalizedBox,
  layout: "horizontal" | "vertical",
  rowIndex: number,
  rowCount: number
): NormalizedBox {
  if (rowCount <= 1 || rowIndex < 0) return region
  if (layout === "horizontal") {
    const bandHeight = region.height / rowCount
    return {
      ...region,
      y: region.y + bandHeight * rowIndex,
      height: bandHeight,
    }
  }
  const bandWidth = region.width / rowCount
  return { ...region, x: region.x + bandWidth * rowIndex, width: bandWidth }
}

/** 矩形の中にバブル位置を等間隔配置（位置を保存していない行の推定） */
function computeBubblesInBox(
  region: NormalizedBox,
  config: OMRCellConfig & { type: "choice" }
): ComputedOMRBubble[] {
  const numChoices = config.numChoices
  const bubbles: ComputedOMRBubble[] = []

  // バブルサイズ: 間隔の60%幅、高さは領域高さの70%（実際の印刷バブルに近似）
  const spacing =
    config.layout === "horizontal"
      ? region.width / (numChoices + 1)
      : region.height / (numChoices + 1)
  const bubbleW = spacing * 0.6
  const bubbleH = Math.min(bubbleW * 1.6, region.height * 0.7)

  if (config.layout === "horizontal") {
    const spacing = region.width / (numChoices + 1)
    const cy = region.y + region.height / 2
    for (let i = 0; i < numChoices; i++) {
      bubbles.push({
        normalizedCx: region.x + spacing * (i + 1),
        normalizedCy: cy,
        normalizedWidth: bubbleW,
        normalizedHeight: bubbleH,
        choiceIndex: i,
        label: config.labels[i] ?? String(i + 1),
        isCorrectAnswer: config.correctAnswers.includes(i),
      })
    }
  } else {
    const spacing = region.height / (numChoices + 1)
    const cx = region.x + region.width / 2
    for (let i = 0; i < numChoices; i++) {
      bubbles.push({
        normalizedCx: cx,
        normalizedCy: region.y + spacing * (i + 1),
        normalizedWidth: bubbleW,
        normalizedHeight: bubbleH,
        choiceIndex: i,
        label: config.labels[i] ?? String(i + 1),
        isCorrectAnswer: config.correctAnswers.includes(i),
      })
    }
  }

  return bubbles
}
