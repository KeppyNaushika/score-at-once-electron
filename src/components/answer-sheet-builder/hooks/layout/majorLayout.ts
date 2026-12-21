/**
 * 大問1つの配置。
 *
 * 大問番号ラベルを置き、小問の並べ方（横配置のグリッドか縦配置か）で振り分ける。
 * 単一ページ・複数ページのどちらもここを通る。
 */

import type {
  MajorNumberPlacement,
  MajorNumberVerticalAlign,
  MajorQuestion,
} from "@/types/answerSheetDefinition.types"

import { computeMajorHeight } from "./cellBuilder"
import { isGridHorizontal } from "./gridBuilder"
import { layoutGridMajor } from "./gridMajorLayout"
import type {
  ColumnBounds,
  LayoutColumnSink,
  LayoutPageSink,
  MajorLayoutContext,
} from "./types"
import { layoutVerticalMajor } from "./verticalMajorLayout"

/** 大問番号ラベルの枠の上端と高さ。文字はこの枠の中央に描かれる */
interface MajorNumberLabelBox {
  y: number
  height: number
}

/**
 * 大問番号ラベルの枠を、縦の揃えと置き場所から決める。
 *
 * - 枠の中: 上揃えは1行目、下揃えは最後の行（基本行高さの帯）、中央揃えは大問の高さいっぱい。
 *   下揃えは大問が基本行高さより低いとき、大問の上端より上へはみ出さないよう大問の高さに縮める
 * - 枠の外: 文字の大きさ（全角の枠）と同じ高さの枠にして、上揃えは文字の頭を大問の上端に、
 *   下揃えは文字の足を大問の下端にそろえる。中央揃えは大問の高さの中央
 */
function majorNumberLabelBox(
  verticalAlign: MajorNumberVerticalAlign,
  placement: MajorNumberPlacement,
  startY: number,
  majorHeight: number,
  baseRowHeight: number,
  fontSize: number
): MajorNumberLabelBox {
  if (verticalAlign === "middle") return { y: startY, height: majorHeight }
  const bandHeight =
    placement === "outside" ? Math.min(baseRowHeight, fontSize) : baseRowHeight
  if (verticalAlign === "top") return { y: startY, height: bandHeight }
  const bottomBandHeight = Math.min(bandHeight, majorHeight)
  return {
    y: startY + majorHeight - bottomBandHeight,
    height: bottomBandHeight,
  }
}

/** 大問を段の中に置き、大問の下端の Y を返す */
export function layoutMajorQuestion(
  context: MajorLayoutContext,
  page: LayoutPageSink,
  column: LayoutColumnSink,
  bounds: ColumnBounds,
  major: MajorQuestion,
  majorIndex: number,
  startY: number,
  pageIndex: number
): number {
  const { settings, majorNumWidth, subNumWidth, branchNumWidth } = context
  const { baseRowHeight } = settings
  const horizontalAreaX = bounds.majorNumX + majorNumWidth
  const horizontalAreaWidth = bounds.contentRight - horizontalAreaX
  const majorHeight = computeMajorHeight(
    major,
    baseRowHeight,
    horizontalAreaWidth,
    subNumWidth,
    branchNumWidth
  )

  // 大問番号ラベル（縦の揃えと置き場所で枠の上端と高さが決まる）
  const labelBox = majorNumberLabelBox(
    settings.majorNumberVerticalAlign,
    settings.majorNumberPlacement,
    startY,
    majorHeight,
    baseRowHeight,
    settings.fonts.majorNumberSize
  )
  page.numberLabels.push({
    text: major.label,
    x: bounds.majorNumX,
    y: labelBox.y,
    width: majorNumWidth,
    height: labelBox.height,
    fontSize: settings.fonts.majorNumberSize,
    ...(settings.fonts.majorNumberWeight === "bold" ? { bold: true } : {}),
    displayMode: "major",
  })

  const placement = {
    major,
    majorIndex,
    startY,
    pageIndex,
    bounds,
    horizontalAreaX,
    horizontalAreaWidth,
  }
  return isGridHorizontal(major.subQuestions)
    ? layoutGridMajor(context, placement, page, column)
    : layoutVerticalMajor(context, placement, page, column)
}
