/**
 * 解答欄ごとの辺の罫線の指定（小問・枝問の `borderStyles`）を、引き終えた罫線に当てる。
 *
 * 罫線は外枠・区切り・番号列など出どころが分かれていて、1本の線が何個もの欄の辺を兼ねる。
 * 出どころごとに指定を見に行くと漏れるので、**ページの罫線を引き終えてから**、欄の辺に
 * 重なる区間だけを切り出して線種を差し替える（`"none"` なら消す）。
 *
 * 縦書きの用紙では、縦組みへの変換を終えた後の座標で当てる。辺の上下左右は印刷した紙の
 * 上での向きになる。
 */

import type {
  BorderStyles,
  CellBorderStyle,
  MajorQuestion,
} from "@/types/answerSheetDefinition.types"
import type {
  ComputedCell,
  ComputedLine,
} from "@/types/answerSheetLayout.types"

/** 同じ直線の上にあるとみなす距離（mm） */
const ON_EDGE_TOLERANCE = 0.01

/** 欄の1辺（軸に平行な線分） */
interface CellEdge {
  axis: "horizontal" | "vertical"
  /** 水平な辺なら y、垂直な辺なら x */
  position: number
  start: number
  end: number
  style: CellBorderStyle
}

/** セルの問題パスから、そのセルの辺の指定を引く */
function borderStylesOfCell(
  cell: ComputedCell,
  majorQuestions: MajorQuestion[]
): BorderStyles | undefined {
  if (cell.cellType !== "answer") return undefined
  const [majorIndex, subIndex, branchIndex] = cell.questionPath
  const subQuestion = majorQuestions[majorIndex]?.subQuestions[subIndex]
  if (!subQuestion) return undefined
  if (branchIndex === undefined) return subQuestion.borderStyles
  return subQuestion.branchQuestions[branchIndex]?.borderStyles
}

function edgesOfCell(
  cell: ComputedCell,
  borderStyles: BorderStyles
): CellEdge[] {
  const left = cell.x
  const right = cell.x + cell.width
  const top = cell.y
  const bottom = cell.y + cell.height
  const edges: CellEdge[] = []
  if (borderStyles.top)
    edges.push({
      axis: "horizontal",
      position: top,
      start: left,
      end: right,
      style: borderStyles.top,
    })
  if (borderStyles.bottom)
    edges.push({
      axis: "horizontal",
      position: bottom,
      start: left,
      end: right,
      style: borderStyles.bottom,
    })
  if (borderStyles.left)
    edges.push({
      axis: "vertical",
      position: left,
      start: top,
      end: bottom,
      style: borderStyles.left,
    })
  if (borderStyles.right)
    edges.push({
      axis: "vertical",
      position: right,
      start: top,
      end: bottom,
      style: borderStyles.right,
    })
  return edges
}

/** 線分を、軸に沿った区間 [from, to] で切り出した線にする */
function sliceLine(
  line: ComputedLine,
  axis: CellEdge["axis"],
  from: number,
  to: number
): ComputedLine {
  return axis === "horizontal"
    ? { ...line, x1: from, x2: to }
    : { ...line, y1: from, y2: to }
}

/** 1本の線に1辺の指定を当てる。重ならなければ元の線をそのまま返す */
function applyEdgeToLine(line: ComputedLine, edge: CellEdge): ComputedLine[] {
  const isHorizontal =
    Math.abs(line.y1 - line.y2) < ON_EDGE_TOLERANCE &&
    Math.abs(line.x1 - line.x2) >= ON_EDGE_TOLERANCE
  const isVertical =
    Math.abs(line.x1 - line.x2) < ON_EDGE_TOLERANCE &&
    Math.abs(line.y1 - line.y2) >= ON_EDGE_TOLERANCE
  if (edge.axis === "horizontal" ? !isHorizontal : !isVertical) return [line]

  const linePosition = edge.axis === "horizontal" ? line.y1 : line.x1
  if (Math.abs(linePosition - edge.position) >= ON_EDGE_TOLERANCE) return [line]

  const lineStart =
    edge.axis === "horizontal"
      ? Math.min(line.x1, line.x2)
      : Math.min(line.y1, line.y2)
  const lineEnd =
    edge.axis === "horizontal"
      ? Math.max(line.x1, line.x2)
      : Math.max(line.y1, line.y2)
  const overlapStart = Math.max(lineStart, edge.start)
  const overlapEnd = Math.min(lineEnd, edge.end)
  if (overlapEnd - overlapStart < ON_EDGE_TOLERANCE) return [line]

  const pieces: ComputedLine[] = []
  if (overlapStart - lineStart >= ON_EDGE_TOLERANCE)
    pieces.push(sliceLine(line, edge.axis, lineStart, overlapStart))
  if (edge.style !== "none")
    pieces.push({
      ...sliceLine(line, edge.axis, overlapStart, overlapEnd),
      style: edge.style,
    })
  if (lineEnd - overlapEnd >= ON_EDGE_TOLERANCE)
    pieces.push(sliceLine(line, edge.axis, overlapEnd, lineEnd))
  return pieces
}

/**
 * ページの罫線に、解答欄ごとの辺の指定を当てた罫線を返す。
 *
 * 指定のある欄が1つも無ければ、受け取った配列をそのまま返す（既存の解答用紙の罫線は
 * 1本も変わらない）。2つの欄が同じ線を辺に持ち、両方が指定していれば、後に並ぶ欄の
 * 指定が勝つ。
 *
 * @param lines - 引き終えたページの罫線（縦書きなら縦組みへ変換した後のもの）
 * @param cells - 同じページのセル（`lines` と同じ座標系）
 * @param majorQuestions - セルの問題パスが指す設問の木
 */
export function applyCellBorderStyles(
  lines: ComputedLine[],
  cells: ComputedCell[],
  majorQuestions: MajorQuestion[]
): ComputedLine[] {
  const edges = cells.flatMap((cell) => {
    const borderStyles = borderStylesOfCell(cell, majorQuestions)
    return borderStyles ? edgesOfCell(cell, borderStyles) : []
  })
  if (edges.length === 0) return lines

  return edges.reduce(
    (currentLines, edge) =>
      currentLines.flatMap((line) => applyEdgeToLine(line, edge)),
    lines
  )
}
