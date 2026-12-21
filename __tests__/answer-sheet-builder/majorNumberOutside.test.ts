/**
 * 大問番号の縦の揃え（上揃え・中央揃え・下揃え）と置き場所（枠の中・枠の外）。
 *
 * - 枠の外は、入試の解答用紙のように大問番号を外枠の左の外に書き、枠は小問から始める
 * - どの組み合わせでも、セルの位置・大きさ（試験に変換したときの切り出し）と補正用マークは
 *   変わらない
 * - 旧「結合」は中央揃え＋枠の中、旧「四角」は上揃え＋枠の中で、見た目は変更前と同じ
 */

import { describe, expect, it } from "vitest"

import {
  createDefaultBranchQuestion,
  createDefaultDefinition,
  createDefaultSubQuestion,
} from "@/components/answer-sheet-builder/constants"
import { computeLayoutFromDefinition } from "@/components/answer-sheet-builder/hooks/layout/computeLayout"
import { computeMultiPageLayoutFromDefinition } from "@/components/answer-sheet-builder/hooks/layout/computeMultiPageLayout"
import {
  type AnswerSheetDefinition,
  type GlobalSettings,
  MAJOR_NUMBER_PLACEMENTS,
  MAJOR_NUMBER_VERTICAL_ALIGNS,
  type MajorNumberPlacement,
  type MajorNumberVerticalAlign,
} from "@/types/answerSheetDefinition.types"
import type {
  ComputedCell,
  ComputedLine,
  ComputedNumberLabel,
} from "@/types/answerSheetLayout.types"

const EPS = 0.01

/** 縦配置の大問・横配置（グリッド）の大問・枝問のある大問を持つ解答用紙 */
function definitionWith(
  majorNumberVerticalAlign: MajorNumberVerticalAlign,
  majorNumberPlacement: MajorNumberPlacement,
  overrides: Partial<GlobalSettings> = {}
): AnswerSheetDefinition {
  const definition = createDefaultDefinition()
  return {
    ...definition,
    settings: {
      ...definition.settings,
      majorNumberVerticalAlign,
      majorNumberPlacement,
      ...overrides,
    },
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

/** 大問番号のラベル（小問・枝問の番号を除く） */
function majorLabelsOf(labels: ComputedNumberLabel[]): ComputedNumberLabel[] {
  return labels.filter((label) => label.displayMode === "major")
}

/** 大問の上端・下端。大問に属するセル（小問番号・枝問番号・解答欄）の広がりから取る */
function majorExtentOf(
  cells: ComputedCell[],
  majorIndex: number
): { top: number; bottom: number } {
  const majorCells = cells.filter((cell) => cell.questionPath[0] === majorIndex)
  return {
    top: Math.min(...majorCells.map((cell) => cell.y)),
    bottom: Math.max(...majorCells.map((cell) => cell.y + cell.height)),
  }
}

const ALIGN_PLACEMENT_COMBINATIONS = MAJOR_NUMBER_VERTICAL_ALIGNS.flatMap(
  (verticalAlign) =>
    MAJOR_NUMBER_PLACEMENTS.map((placement) => ({ verticalAlign, placement }))
)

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
    for (const verticalAlign of MAJOR_NUMBER_VERTICAL_ALIGNS) {
      it(`大問番号列の中には罫線が無く、外枠の左辺は列の右端にある（${name}・${verticalAlign}）`, () => {
        const definition = definitionWith(verticalAlign, "outside", overrides)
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
  }

  it("複数ページのレイアウト（PDF 出力が使う）と2段組みにも効く", () => {
    const definition = definitionWith("top", "outside", {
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

  it("枠の中では大問番号列の罫線を引く（これまでどおり）", () => {
    for (const verticalAlign of MAJOR_NUMBER_VERTICAL_ALIGNS) {
      const layout = computeLayoutFromDefinition(
        definitionWith(verticalAlign, "inside")
      )
      expect(
        layout.lines.some((line) => line.lineType === "majorNumberColumn")
      ).toBe(true)
    }
  })
})

describe("大問番号の縦の揃えと置き場所の組み合わせ", () => {
  for (const { verticalAlign, placement } of ALIGN_PLACEMENT_COMBINATIONS) {
    it(`${verticalAlign}・${placement}: 番号ラベルの枠は揃えに従い、大問の中に収まる`, () => {
      const definition = definitionWith(verticalAlign, placement)
      const layout = computeLayoutFromDefinition(definition)
      const { baseRowHeight, fonts, margins, columnWidths } =
        definition.settings
      const bandHeight =
        placement === "outside"
          ? Math.min(baseRowHeight, fonts.majorNumberSize)
          : baseRowHeight
      const majorLabels = majorLabelsOf(layout.numberLabels)
      expect(majorLabels.map((label) => label.text)).toEqual(["1", "2", "3"])

      majorLabels.forEach((label, majorIndex) => {
        const { top, bottom } = majorExtentOf(layout.cells, majorIndex)
        const majorHeight = bottom - top
        // 横の位置は列の幅を確保したまま（どの組み合わせでも同じ）
        expect(label.x).toBeCloseTo(margins.left)
        expect(label.width).toBeCloseTo(columnWidths.majorNumber)
        expect(label.fontSize).toBe(fonts.majorNumberSize)

        if (verticalAlign === "middle") {
          // 大問の高さの中央
          expect(label.y).toBeCloseTo(top)
          expect(label.height).toBeCloseTo(majorHeight)
        } else if (verticalAlign === "top") {
          // 上揃え: 大問の上端から1行分（枠の外は文字の高さ程度）
          expect(label.y).toBeCloseTo(top)
          expect(label.height).toBeCloseTo(bandHeight)
        } else {
          // 下揃え: 大問の下端から1行分（枠の外は文字の高さ程度）。上揃えと対称
          const expectedHeight = Math.min(bandHeight, majorHeight)
          expect(label.y + label.height).toBeCloseTo(bottom)
          expect(label.height).toBeCloseTo(expectedHeight)
        }
        // 番号は大問の上端・下端からはみ出さない
        expect(label.y).toBeGreaterThanOrEqual(top - EPS)
        expect(label.y + label.height).toBeLessThanOrEqual(bottom + EPS)
      })
    })
  }

  it("大問の高さが1行より低くても、下揃えの番号は大問の上端より上へはみ出さない", () => {
    const definition = definitionWith("bottom", "inside")
    const lowDefinition: AnswerSheetDefinition = {
      ...definition,
      majorQuestions: [
        {
          id: "major-low",
          label: "1",
          subQuestions: [
            {
              ...createDefaultSubQuestion("(1)"),
              id: "s-low",
              heightMultiplier: 0.5,
            },
          ],
        },
      ],
    }
    const layout = computeLayoutFromDefinition(lowDefinition)
    const [label] = majorLabelsOf(layout.numberLabels)
    const { top, bottom } = majorExtentOf(layout.cells, 0)
    expect(label.y).toBeCloseTo(top)
    expect(label.y + label.height).toBeCloseTo(bottom)
  })

  it("セルの位置・大きさと補正用マークは、どの組み合わせでも同じ", () => {
    const reference = computeMultiPageLayoutFromDefinition(
      definitionWith("middle", "inside")
    )
    for (const { verticalAlign, placement } of ALIGN_PLACEMENT_COMBINATIONS) {
      const layout = computeMultiPageLayoutFromDefinition(
        definitionWith(verticalAlign, placement)
      )
      expect(layout.pages.map((page) => page.cells)).toEqual(
        reference.pages.map((page) => page.cells)
      )
      expect(layout.pages.map((page) => page.omrMarkerPositions)).toEqual(
        reference.pages.map((page) => page.omrMarkerPositions)
      )
    }
  })
})

/**
 * 変更前の「結合」（"multirow"）と「四角」（"boxed-top"）の出力を、変更前の規則で組み立てて比べる。
 *
 * 変更前は、罫線・セル・補正用マーク・ヘッダーは2つの表示で共通で、違うのは大問番号ラベルの
 * 高さだけだった（結合は大問の高さ、四角は基本行高さ。上端はどちらも大問の上端、横は大問番号列）。
 */
describe("旧「結合」「四角」の見た目は変わらない", () => {
  for (const [name, overrides] of [
    ["1段", {}],
    [
      "2段組み",
      {
        multiColumn: {
          enabled: true,
          columnCount: 2,
          columnGapMm: 5,
          dividerLine: "solid",
          dividerLineWidth: 0.3,
        },
      },
    ],
    ["縦書き", { verticalLayout: true }],
  ] as const) {
    it(`中央揃え＋枠の中と上揃え＋枠の中は、大問番号ラベルの高さ以外は同じ（${name}・単一ページ）`, () => {
      const middle = computeLayoutFromDefinition(
        definitionWith("middle", "inside", overrides)
      )
      const top = computeLayoutFromDefinition(
        definitionWith("top", "inside", overrides)
      )
      expect(top.cells).toEqual(middle.cells)
      expect(top.lines).toEqual(middle.lines)
      expect(top.omrMarkerPositions).toEqual(middle.omrMarkerPositions)
      expect(top.headerFields).toEqual(middle.headerFields)
      expect(
        top.numberLabels.filter((label) => label.displayMode !== "major")
      ).toEqual(
        middle.numberLabels.filter((label) => label.displayMode !== "major")
      )
      expect(
        middle.lines.some((line) => line.lineType === "majorNumberColumn")
      ).toBe(true)
    })

    it(`中央揃え＋枠の中と上揃え＋枠の中は、大問番号ラベルの高さ以外は同じ（${name}・複数ページ）`, () => {
      const middle = computeMultiPageLayoutFromDefinition(
        definitionWith("middle", "inside", overrides)
      )
      const top = computeMultiPageLayoutFromDefinition(
        definitionWith("top", "inside", overrides)
      )
      expect(top.totalPages).toBe(middle.totalPages)
      top.pages.forEach((topPage, pageIndex) => {
        const middlePage = middle.pages[pageIndex]
        expect(topPage.cells).toEqual(middlePage.cells)
        expect(topPage.lines).toEqual(middlePage.lines)
        expect(topPage.omrMarkerPositions).toEqual(
          middlePage.omrMarkerPositions
        )
        expect(topPage.headerFields).toEqual(middlePage.headerFields)
        expect(
          topPage.numberLabels.filter((label) => label.displayMode !== "major")
        ).toEqual(
          middlePage.numberLabels.filter(
            (label) => label.displayMode !== "major"
          )
        )
      })
    })
  }

  for (const [legacyName, verticalAlign] of [
    ["結合", "middle"],
    ["四角", "top"],
  ] as const) {
    it(`${legacyName}相当の大問番号ラベルは、変更前の規則どおりの位置と大きさ（単一ページ・複数ページ）`, () => {
      const definition = definitionWith(verticalAlign, "inside")
      const { baseRowHeight, fonts, margins, columnWidths } =
        definition.settings
      const single = computeLayoutFromDefinition(definition)
      const multiPage = computeMultiPageLayoutFromDefinition(definition)
      const layouts = [
        { cells: single.cells, numberLabels: single.numberLabels },
        ...multiPage.pages,
      ]
      for (const layout of layouts) {
        const expectedLabels = definition.majorQuestions.map(
          (majorQuestion, majorIndex) => {
            const { top, bottom } = majorExtentOf(layout.cells, majorIndex)
            return {
              text: majorQuestion.label,
              x: margins.left,
              y: top,
              width: columnWidths.majorNumber,
              height: verticalAlign === "middle" ? bottom - top : baseRowHeight,
              fontSize: fonts.majorNumberSize,
            }
          }
        )
        const actualLabels = majorLabelsOf(layout.numberLabels)
        expect(actualLabels).toHaveLength(definition.majorQuestions.length)
        actualLabels.forEach((label, labelIndex) => {
          const expectedLabel = expectedLabels[labelIndex]
          expect(label.text).toBe(expectedLabel.text)
          expect(label.x).toBeCloseTo(expectedLabel.x)
          expect(label.y).toBeCloseTo(expectedLabel.y)
          expect(label.width).toBeCloseTo(expectedLabel.width)
          expect(label.height).toBeCloseTo(expectedLabel.height)
          expect(label.fontSize).toBe(expectedLabel.fontSize)
        })
      }
    })
  }
})

describe("大問番号の太さ", () => {
  it("太字のときだけ大問番号ラベルが太字になり、小問・枝問の番号とほかの出力は変わらない", () => {
    const normal = definitionWith("top", "outside")
    const bold = definitionWith("top", "outside", {
      fonts: { ...normal.settings.fonts, majorNumberWeight: "bold" },
    })
    const normalLayout = computeMultiPageLayoutFromDefinition(normal)
    const boldLayout = computeMultiPageLayoutFromDefinition(bold)
    for (const [pageIndex, boldPage] of boldLayout.pages.entries()) {
      const normalPage = normalLayout.pages[pageIndex]
      for (const label of majorLabelsOf(boldPage.numberLabels)) {
        expect(label.bold).toBe(true)
      }
      for (const label of normalPage.numberLabels) {
        expect(label.bold).toBeUndefined()
      }
      expect(
        boldPage.numberLabels.map(({ bold: _bold, ...label }) => label)
      ).toEqual(normalPage.numberLabels)
      expect(
        boldPage.numberLabels.filter((label) => label.displayMode !== "major")
      ).toEqual(
        normalPage.numberLabels.filter((label) => label.displayMode !== "major")
      )
      expect(boldPage.cells).toEqual(normalPage.cells)
      expect(boldPage.lines).toEqual(normalPage.lines)
    }
  })
})
