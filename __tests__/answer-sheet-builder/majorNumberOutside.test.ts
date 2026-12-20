/**
 * 大問番号を枠の外に置く表示（`numberDisplayMode: "outside"`）。
 *
 * 入試の解答用紙のように、大問番号は外枠の左上の外に書き、枠は小問から始める。
 * セルの位置・大きさ（試験に変換したときの切り出し）と補正用マークは変わらない。
 */

import { describe, expect, it } from "vitest"

import {
  createDefaultBranchQuestion,
  createDefaultDefinition,
  createDefaultSubQuestion,
} from "@/components/answer-sheet-builder/constants"
import { computeLayoutFromDefinition } from "@/components/answer-sheet-builder/hooks/layout/computeLayout"
import { computeMultiPageLayoutFromDefinition } from "@/components/answer-sheet-builder/hooks/layout/computeMultiPageLayout"
import type {
  AnswerSheetDefinition,
  GlobalSettings,
  MajorNumberDisplayMode,
} from "@/types/answerSheetDefinition.types"
import type { ComputedLine } from "@/types/answerSheetLayout.types"

const EPS = 0.01

/** 縦配置の大問・横配置（グリッド）の大問・枝問のある大問を持つ解答用紙 */
function definitionWith(
  numberDisplayMode: MajorNumberDisplayMode,
  overrides: Partial<GlobalSettings> = {}
): AnswerSheetDefinition {
  const definition = createDefaultDefinition()
  return {
    ...definition,
    settings: { ...definition.settings, numberDisplayMode, ...overrides },
    majorQuestions: [
      {
        id: "major-1",
        label: "1",
        subQuestions: [
          { ...createDefaultSubQuestion("(1)"), id: "s11", layoutWidth: "1/2" },
          { ...createDefaultSubQuestion("(2)"), id: "s12", layoutWidth: "1/2" },
        ],
      },
      {
        id: "major-2",
        label: "2",
        subQuestions: [
          {
            ...createDefaultSubQuestion("(1)"),
            id: "s21",
            heightMultiplier: 3,
          },
          { ...createDefaultSubQuestion("(2)"), id: "s22" },
        ],
      },
      {
        id: "major-3",
        label: "3",
        subQuestions: [
          {
            ...createDefaultSubQuestion("(1)"),
            id: "s31",
            branchQuestions: [
              { ...createDefaultBranchQuestion("ア"), id: "b311" },
              { ...createDefaultBranchQuestion("イ"), id: "b312" },
            ],
          },
        ],
      },
    ],
  }
}

/** 大問番号列 [left, right] の内側に入り込む線 */
function linesInsideColumn(
  lines: ComputedLine[],
  left: number,
  right: number
): ComputedLine[] {
  return lines.filter((line) => {
    const lineLeft = Math.min(line.x1, line.x2)
    const lineRight = Math.max(line.x1, line.x2)
    return lineLeft < right - EPS && lineRight > left + EPS
  })
}

describe("大問番号を枠の外に置く", () => {
  for (const [name, overrides] of [
    ["大問の間をあける", {}],
    [
      "大問の間をあけない",
      {
        spacing: {
          ...createDefaultDefinition().settings.spacing,
          majorQuestionSpacing: 0,
        },
      },
    ],
  ] as const) {
    it(`大問番号列の中には罫線が無く、外枠の左辺は列の右端にある（${name}）`, () => {
      const definition = definitionWith("outside", overrides)
      const layout = computeLayoutFromDefinition(definition)
      const { margins, columnWidths } = definition.settings
      const left = margins.left
      const right = margins.left + columnWidths.majorNumber

      expect(linesInsideColumn(layout.lines, left, right)).toEqual([])
      expect(
        layout.lines.filter(
          (line) =>
            Math.abs(line.x1 - left) < EPS && Math.abs(line.x2 - left) < EPS
        )
      ).toEqual([])
      const leftEdges = layout.lines.filter(
        (line) =>
          Math.abs(line.x1 - right) < EPS &&
          Math.abs(line.x2 - right) < EPS &&
          line.lineType === "outer"
      )
      expect(leftEdges.length).toBeGreaterThan(0)
      expect(
        layout.lines.some((line) => line.lineType === "majorNumberColumn")
      ).toBe(false)
    })
  }

  it("大問番号は列の中の、大問の上端にそろえて置く", () => {
    const layout = computeLayoutFromDefinition(definitionWith("outside"))
    const majorLabels = layout.numberLabels.filter(
      (label) => label.displayMode === "outside"
    )
    expect(majorLabels.map((label) => label.text)).toEqual(["1", "2", "3"])
    const { fonts, baseRowHeight } = definitionWith("outside").settings
    for (const label of majorLabels) {
      expect(label.height).toBeCloseTo(
        Math.min(baseRowHeight, fonts.majorNumberSize * 1.2)
      )
    }
  })

  it("セルの位置・大きさと補正用マークは、結合の表示と同じ", () => {
    const outside = computeMultiPageLayoutFromDefinition(
      definitionWith("outside")
    )
    const multirow = computeMultiPageLayoutFromDefinition(
      definitionWith("multirow")
    )
    expect(outside.pages.map((page) => page.cells)).toEqual(
      multirow.pages.map((page) => page.cells)
    )
    expect(outside.pages.map((page) => page.omrMarkerPositions)).toEqual(
      multirow.pages.map((page) => page.omrMarkerPositions)
    )
  })

  it("複数ページのレイアウト（PDF 出力が使う）と2段組みにも効く", () => {
    const definition = definitionWith("outside", {
      multiColumn: {
        enabled: true,
        columnCount: 2,
        columnGapMm: 5,
        dividerLine: null,
        dividerLineWidth: 0.3,
      },
    })
    const page = computeMultiPageLayoutFromDefinition(definition).pages[0]
    const { margins, columnWidths } = definition.settings
    const left = margins.left
    const right = margins.left + columnWidths.majorNumber
    expect(linesInsideColumn(page.lines, left, right)).toEqual([])
    expect(
      page.lines.some((line) => line.lineType === "majorNumberColumn")
    ).toBe(false)
  })

  it("結合・四角の表示では大問番号列の罫線を引く（これまでどおり）", () => {
    for (const mode of ["multirow", "boxed-top"] as const) {
      const layout = computeLayoutFromDefinition(definitionWith(mode))
      expect(
        layout.lines.some((line) => line.lineType === "majorNumberColumn")
      ).toBe(true)
    }
  })
})
