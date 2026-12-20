/**
 * 大問1つの配置。
 *
 * 大問番号ラベルを置き、小問の並べ方（横配置のグリッドか縦配置か）で振り分ける。
 * 単一ページ・複数ページのどちらもここを通る。
 */

import type {
  MajorNumberDisplayMode,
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

/**
 * 大問番号ラベルの枠の高さ。文字はこの枠の中央に描かれる。
 * 枠の外に置くときは、文字の高さ程度の枠にして、文字の頭を大問の上端にそろえる。
 */
function majorNumberLabelHeight(
  displayMode: MajorNumberDisplayMode,
  majorHeight: number,
  baseRowHeight: number,
  fontSize: number
): number {
  if (displayMode === "multirow") return majorHeight
  if (displayMode === "outside") return Math.min(baseRowHeight, fontSize * 1.2)
  // 四角（と、DB に入っていた想定外の値）は1行目
  return baseRowHeight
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

  // 大問番号ラベル（結合は大問の高さの中央、四角は1行目の中央、
  // 枠の外は枠の上端に文字の頭をそろえる）
  page.numberLabels.push({
    text: major.label,
    x: bounds.majorNumX,
    y: startY,
    width: majorNumWidth,
    height: majorNumberLabelHeight(
      settings.numberDisplayMode,
      majorHeight,
      baseRowHeight,
      settings.fonts.majorNumberSize
    ),
    fontSize: settings.fonts.majorNumberSize,
    displayMode: settings.numberDisplayMode,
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
