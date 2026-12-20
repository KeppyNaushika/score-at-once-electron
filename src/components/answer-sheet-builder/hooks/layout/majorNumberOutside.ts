/**
 * 大問番号を枠の外に置く表示（`majorNumberPlacement: "outside"`）の罫線。
 *
 * 入試の解答用紙によくある、大問番号を外枠の左上の外に書き、枠は小問から始める形。
 * 大問の配置と罫線はいつもどおり大問番号列を含めて引き、段の罫線を引き終えてから
 * 大問番号列の中の罫線を取り除き、外枠の左辺を大問番号列の右へ寄せる。
 * 列の幅は確保したままなので、セルの位置・大きさ（＝試験に変換したときの切り出し）は
 * ほかの表示と変わらない。
 */

import type { ComputedLine } from "@/types/answerSheetLayout.types"

/** 同じ直線の上にあるとみなす距離（mm） */
const ON_LINE_TOLERANCE = 0.01

/** 罫線を寄せる段の大問番号列 */
export interface MajorNumberColumnArea {
  /** 大問番号列の左端（段の左端） */
  left: number
  /** 大問番号列の右端（小問を並べる領域の左端） */
  right: number
  /** 段の内容の上端・下端。ほかの段の罫線に触れないための範囲 */
  top: number
  bottom: number
}

function isHorizontal(line: ComputedLine): boolean {
  return Math.abs(line.y1 - line.y2) < ON_LINE_TOLERANCE
}

function isVertical(line: ComputedLine): boolean {
  return Math.abs(line.x1 - line.x2) < ON_LINE_TOLERANCE
}

function withinRows(line: ComputedLine, area: MajorNumberColumnArea): boolean {
  const lineTop = Math.min(line.y1, line.y2)
  const lineBottom = Math.max(line.y1, line.y2)
  return (
    lineTop >= area.top - ON_LINE_TOLERANCE &&
    lineBottom <= area.bottom + ON_LINE_TOLERANCE
  )
}

/** 1本の線を、大問番号列を外に出した形に直す（消すなら空配列） */
function relocateLine(
  line: ComputedLine,
  area: MajorNumberColumnArea
): ComputedLine[] {
  if (!withinRows(line, area)) return [line]

  if (isVertical(line)) {
    // 大問番号列の仕切り線は、寄せてきた外枠の左辺と重なるので消す
    if (line.lineType === "majorNumberColumn") return []
    // 段の左端の縦線（外枠の左辺・横配置の大問番号の枠の左辺）は列の右端へ寄せる
    if (Math.abs(line.x1 - area.left) < ON_LINE_TOLERANCE)
      return [{ ...line, x1: area.right, x2: area.right }]
    return [line]
  }

  if (isHorizontal(line)) {
    // 大問番号列を横切る部分を切り落とす（列の中だけの線は消える）
    const lineStart = Math.min(line.x1, line.x2)
    const lineEnd = Math.max(line.x1, line.x2)
    if (lineEnd <= area.left + ON_LINE_TOLERANCE) return [line]
    if (lineStart >= area.right - ON_LINE_TOLERANCE) return [line]
    const keptStart = Math.max(lineStart, area.right)
    if (lineEnd - keptStart < ON_LINE_TOLERANCE) return []
    return [{ ...line, x1: keptStart, x2: lineEnd }]
  }

  return [line]
}

/** 座標・線種・太さ・種別がすべて同じ線を1本にまとめる（寄せた線は重なりやすい） */
function dedupeLines(lines: ComputedLine[]): ComputedLine[] {
  const seen = new Set<string>()
  return lines.filter((line) => {
    const key = [
      line.x1.toFixed(3),
      line.y1.toFixed(3),
      line.x2.toFixed(3),
      line.y2.toFixed(3),
      line.style,
      line.strokeWidth ?? "",
      line.lineType,
    ].join("|")
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/**
 * 段の罫線を、大問番号を枠の外に置く形に直して返す。
 *
 * - 大問番号列を横切る横線（外枠の上辺・下辺・大問の区切り）は列の右端から始める
 * - 段の左端の縦線は列の右端へ寄せ、大問番号列の仕切り線は消す
 *
 * @param lines - 段の罫線を引き終えたページの罫線（縦組みへ変換する前の座標）
 * @param area - 直す段の大問番号列
 */
export function placeMajorNumbersOutside(
  lines: ComputedLine[],
  area: MajorNumberColumnArea
): ComputedLine[] {
  return dedupeLines(lines.flatMap((line) => relocateLine(line, area)))
}
