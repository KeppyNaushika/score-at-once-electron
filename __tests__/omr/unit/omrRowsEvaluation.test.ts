/**
 * 完答の枠の判定（行ごとの判定を合わせる）テスト
 */

import { describe, expect, it } from "vitest"

import type { OmrRowJudgment } from "../../../src/lib/omr/omrRowsEvaluation"
import { combineOmrRows } from "../../../src/lib/omr/omrRowsEvaluation"

/** 行の判定を作る。既定は「正答の1つをはっきりマークした行」 */
function row(
  recognizedValues: string[],
  correctLabels: string[],
  overrides: Partial<OmrRowJudgment> = {}
): OmrRowJudgment {
  const isCorrect =
    recognizedValues.length === correctLabels.length &&
    recognizedValues.every((label) => correctLabels.includes(label))
  return {
    autoScoreStatus:
      recognizedValues.length === 0
        ? "no_answer"
        : recognizedValues.length > correctLabels.length
          ? "ambiguous"
          : isCorrect
            ? "correct"
            : "incorrect",
    recognizedValues,
    confidence: 0.9,
    residueChoiceIndices: [],
    correctLabels,
    ...overrides,
  }
}

const ordered = { unordered: false }
const unordered = { unordered: true }

describe("combineOmrRows", () => {
  it("行が1つなら行の判定がそのまま枠の判定になる", () => {
    expect(combineOmrRows([row(["2"], ["2"])], ordered).autoScoreStatus).toBe(
      "correct"
    )
    expect(combineOmrRows([row(["3"], ["2"])], ordered).autoScoreStatus).toBe(
      "incorrect"
    )
    expect(combineOmrRows([row([], ["2"])], ordered).autoScoreStatus).toBe(
      "no_answer"
    )
  })

  it("全行が正答のときだけ正答", () => {
    const rows = [row(["−"], ["−"]), row(["3"], ["3"])]
    expect(combineOmrRows(rows, ordered).autoScoreStatus).toBe("correct")
  })

  it("1行でも誤答なら誤答（部分点にしない）", () => {
    const rows = [row(["−"], ["−"]), row(["4"], ["3"])]
    expect(combineOmrRows(rows, ordered).autoScoreStatus).toBe("incorrect")
  })

  it("一部の行だけ無答なら誤答、全行が無答なら無答", () => {
    expect(
      combineOmrRows([row(["−"], ["−"]), row([], ["3"])], ordered)
        .autoScoreStatus
    ).toBe("incorrect")
    expect(
      combineOmrRows([row([], ["−"]), row([], ["3"])], ordered).autoScoreStatus
    ).toBe("no_answer")
  })

  it("1行でも Wマークなら Wマーク", () => {
    const rows = [row(["−"], ["−"]), row(["3", "4"], ["3"])]
    expect(combineOmrRows(rows, ordered).autoScoreStatus).toBe("ambiguous")
  })

  it("順不同: 入れ替えても正答、同じ答えの重複は誤答", () => {
    expect(
      combineOmrRows([row(["2"], ["1"]), row(["1"], ["2"])], unordered)
        .autoScoreStatus
    ).toBe("correct")
    expect(
      combineOmrRows([row(["1"], ["1"]), row(["1"], ["2"])], unordered)
        .autoScoreStatus
    ).toBe("incorrect")
  })

  it("順序ありでは入れ替えは誤答", () => {
    expect(
      combineOmrRows([row(["2"], ["1"]), row(["1"], ["2"])], ordered)
        .autoScoreStatus
    ).toBe("incorrect")
  })

  it("順不同でも一部の行だけ無答なら誤答", () => {
    expect(
      combineOmrRows([row(["1"], ["1"]), row([], ["2"])], unordered)
        .autoScoreStatus
    ).toBe("incorrect")
  })

  it("信頼度は行の最小値、消し跡はどれか1行でもあれば立つ", () => {
    const judgment = combineOmrRows(
      [
        row(["−"], ["−"], { confidence: 0.95 }),
        row(["3"], ["3"], { confidence: 0.4, residueChoiceIndices: [5] }),
      ],
      ordered
    )
    expect(judgment.confidence).toBe(0.4)
    expect(judgment.hasResidue).toBe(true)
  })

  it("マークされた記号を行の順につなぐ", () => {
    const judgment = combineOmrRows(
      [row(["−"], ["−"]), row(["3"], ["3"])],
      ordered
    )
    expect(judgment.recognizedValues).toEqual(["−", "3"])
  })

  it("行が無い枠は無答", () => {
    expect(combineOmrRows([], ordered).autoScoreStatus).toBe("no_answer")
  })
})
