/**
 * 欄の中の答えの枠（小問・枝問の `answerBox`）の罫線。
 *
 * 枠は欄の角に置き、その角で交わる2辺は欄の罫線をそのまま使う。引くのは欄の内側に入る
 * 残りの2辺だけ（右下の枠なら、左の辺と上の辺）。求める過程を書く欄の右下の「(答)」の
 * 枠のように、欄の外枠と線を共有する枠になる。
 *
 * 縦書きの用紙では、縦組みへの変換を終えた後の座標で当てる。角は印刷した紙の上での向き。
 */

import type {
  AnswerBox,
  BorderConfig,
  MajorQuestion,
} from "@/types/answerSheetDefinition.types"
import type {
  ComputedCell,
  ComputedLine,
} from "@/types/answerSheetLayout.types"

import { getLineWidth } from "./layoutUtils"

/** 欄の幅・高さいっぱいとみなす距離（mm） */
const ON_LINE_TOLERANCE = 0.01

/** 枠の線の種別。小問の欄は小問の区切り、枝問の欄は枝問の区切りと同じ線にする */
type AnswerBoxLineType = "sub" | "branch"

/** セルの問題パスから、そのセルの答えの枠と線の種別を引く */
function answerBoxOfCell(
  cell: ComputedCell,
  majorQuestions: MajorQuestion[]
): { answerBox: AnswerBox; lineType: AnswerBoxLineType } | undefined {
  if (cell.cellType !== "answer") return undefined
  const [majorIndex, subIndex, branchIndex] = cell.questionPath
  const subQuestion = majorQuestions[majorIndex]?.subQuestions[subIndex]
  if (!subQuestion) return undefined
  if (branchIndex === undefined) {
    return subQuestion.answerBox
      ? { answerBox: subQuestion.answerBox, lineType: "sub" }
      : undefined
  }
  const branchQuestion = subQuestion.branchQuestions[branchIndex]
  return branchQuestion?.answerBox
    ? { answerBox: branchQuestion.answerBox, lineType: "branch" }
    : undefined
}

/** 1つの欄の答えの枠の2辺 */
function linesOfAnswerBox(
  cell: ComputedCell,
  answerBox: AnswerBox,
  lineType: AnswerBoxLineType,
  borderConfig: BorderConfig
): ComputedLine[] {
  // 欄より大きい枠は欄に収める
  const boxWidth = Math.min(answerBox.widthMm, cell.width)
  const boxHeight = Math.min(answerBox.heightMm, cell.height)
  if (boxWidth <= 0 || boxHeight <= 0) return []

  const isRight = answerBox.corner.endsWith("right")
  const isBottom = answerBox.corner.startsWith("bottom")
  const left = isRight ? cell.x + cell.width - boxWidth : cell.x
  const right = left + boxWidth
  const top = isBottom ? cell.y + cell.height - boxHeight : cell.y
  const bottom = top + boxHeight
  // 欄の内側に入る辺: 縦の辺は角の反対側、横の辺も角の反対側
  const innerX = isRight ? left : right
  const innerY = isBottom ? top : bottom

  const common = {
    style:
      lineType === "sub" ? borderConfig.subDivider : borderConfig.branchDivider,
    strokeWidth: getLineWidth(lineType, borderConfig),
    lineType: "answerBox",
  }
  const boxLines: ComputedLine[] = []
  // 欄の幅いっぱいの枠の縦の辺は、欄の反対側の罫線と重なるので引かない（引くと、辺ごとの
  // 罫線の指定でその辺を消しても枠の線が残る）。高さいっぱいの横の辺も同じ
  if (boxWidth < cell.width - ON_LINE_TOLERANCE)
    boxLines.push({ x1: innerX, y1: top, x2: innerX, y2: bottom, ...common })
  if (boxHeight < cell.height - ON_LINE_TOLERANCE)
    boxLines.push({ x1: left, y1: innerY, x2: right, y2: innerY, ...common })
  return boxLines
}

/**
 * ページの罫線に、欄の中の答えの枠の線を足して返す。
 *
 * 答えの枠を持つ欄が1つも無ければ、受け取った配列をそのまま返す（既存の解答用紙の罫線は
 * 1本も変わらない）。
 *
 * @param lines - 引き終えたページの罫線（縦書きなら縦組みへ変換した後のもの）
 * @param cells - 同じページのセル（`lines` と同じ座標系）
 * @param majorQuestions - セルの問題パスが指す設問の木
 * @param borderConfig - 枠の線種と太さを決める用紙の罫線設定
 */
export function addAnswerBoxLines(
  lines: ComputedLine[],
  cells: ComputedCell[],
  majorQuestions: MajorQuestion[],
  borderConfig: BorderConfig
): ComputedLine[] {
  const boxLines = cells.flatMap((cell) => {
    const found = answerBoxOfCell(cell, majorQuestions)
    return found
      ? linesOfAnswerBox(cell, found.answerBox, found.lineType, borderConfig)
      : []
  })
  return boxLines.length > 0 ? [...lines, ...boxLines] : lines
}
