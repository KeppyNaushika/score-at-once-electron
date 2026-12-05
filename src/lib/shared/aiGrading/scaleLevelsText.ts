/**
 * 類型方式の設問の類型の一覧を、AI へ送る文にする（docs/vlm-grading-design.md §4-8-6）
 *
 * AI採点の指示（`questionGrading.ts`）に載せる。類型は id（uuid）で識別させる。
 *
 * 類型の点数は送らない。類型が評価そのもので、点は教員が類型ごとに決めた点数から導くため
 * （点を見せると、AI が点で選ぶようになる）。並びは呼び出し側が渡した順（`sortOrder` の順）のまま
 * 変えない。同じ入力からは同じ文になる。
 */

import type { ScoreScaleLevel } from "@prisma/client"

/** 送る類型の値（記号・説明と、選ばせる id） */
export type ScaleLevelForPrompt = Readonly<
  Pick<ScoreScaleLevel, "id" | "label" | "description">
>

/** 類型の記号。空なら「（記号なし）」にする */
export function scaleLevelLabelText(
  scaleLevel: Pick<ScaleLevelForPrompt, "label">
): string {
  const label = scaleLevel.label.trim()
  return label === "" ? "（記号なし）" : label
}

/**
 * 類型の一覧の節。類型が無ければ null（節ごと省く。類型方式でない設問）。
 * 1行1類型で「id・記号・説明」を並べる
 */
export function formatScaleLevelsSection(
  scaleLevels: readonly ScaleLevelForPrompt[]
): string | null {
  if (scaleLevels.length === 0) return null
  const lines = scaleLevels.map((scaleLevel) => {
    const description = scaleLevel.description.trim()
    return `- id: ${scaleLevel.id} ／ ${scaleLevelLabelText(scaleLevel)} ／ ${description === "" ? "（説明なし）" : description}`
  })
  return [
    "## 類型",
    "この設問は類型方式です。正答・誤答・部分点は付けず、教員が定めた次の類型（記号と説明）のうち、答案に当てはまるものを id で選びます。",
    ...lines,
  ].join("\n")
}
