/**
 * 解答欄の辺ごとの罫線の指定（小問・枝問の `borderStyles`）が、プレビューと PDF の
 * 両方が使うレイアウトの罫線に効くこと。
 *
 * 列は前からあったが、描画は一度も読んでいなかった。指定の無い解答用紙の罫線は
 * 1本も変わってはいけない。
 */

import { describe, expect, it } from "vitest"

import {
  createDefaultBranchQuestion,
  createDefaultDefinition,
  createDefaultMajorQuestion,
  createDefaultSubQuestion,
} from "@/components/answer-sheet-builder/constants"
import { applyCellBorderStyles } from "@/components/answer-sheet-builder/hooks/layout/cellBorderOverrides"
import { computeLayoutFromDefinition } from "@/components/answer-sheet-builder/hooks/layout/computeLayout"
import { computeMultiPageLayoutFromDefinition } from "@/components/answer-sheet-builder/hooks/layout/computeMultiPageLayout"
import type {
  AnswerSheetDefinition,
  BorderStyles,
} from "@/types/answerSheetDefinition.types"
import type {
  ComputedCell,
  ComputedLine,
} from "@/types/answerSheetLayout.types"

const EPS = 0.01

/** 大問1（小問(1)(2)、(2)は枝問ア・イ）を持つ解答用紙 */
function definitionWith(
  options: {
    sub1?: BorderStyles
    branch2?: BorderStyles
    verticalLayout?: boolean
  } = {}
): AnswerSheetDefinition {
  const definition = createDefaultDefinition()
  const major = createDefaultMajorQuestion("1")
  const sub1 = {
    ...createDefaultSubQuestion("(1)"),
    borderStyles: options.sub1,
  }
  const sub2 = {
    ...createDefaultSubQuestion("(2)"),
    branchQuestions: [
      createDefaultBranchQuestion("ア"),
      {
        ...createDefaultBranchQuestion("イ"),
        borderStyles: options.branch2,
      },
    ],
  }
  return {
    ...definition,
    settings: {
      ...definition.settings,
      verticalLayout: options.verticalLayout ?? false,
    },
    majorQuestions: [{ ...major, subQuestions: [sub1, sub2] }],
  }
}

function answerCell(cells: ComputedCell[], path: number[]): ComputedCell {
  const cell = cells.find(
    (candidate) =>
      candidate.cellType === "answer" &&
      candidate.questionPath.join(",") === path.join(",")
  )
  if (!cell) throw new Error(`answer cell ${path.join(",")} not found`)
  return cell
}

/** 水平線 y の上で、区間 [from, to] に重なる線 */
function horizontalLinesOn(
  lines: ComputedLine[],
  y: number,
  from: number,
  to: number
): ComputedLine[] {
  return lines.filter(
    (line) =>
      Math.abs(line.y1 - y) < EPS &&
      Math.abs(line.y2 - y) < EPS &&
      Math.min(line.x2, line.x1) < to - EPS &&
      Math.max(line.x2, line.x1) > from + EPS
  )
}

/** 垂直線 x の上で、区間 [from, to] に重なる線 */
function verticalLinesOn(
  lines: ComputedLine[],
  x: number,
  from: number,
  to: number
): ComputedLine[] {
  return lines.filter(
    (line) =>
      Math.abs(line.x1 - x) < EPS &&
      Math.abs(line.x2 - x) < EPS &&
      Math.min(line.y2, line.y1) < to - EPS &&
      Math.max(line.y2, line.y1) > from + EPS
  )
}

describe("解答欄の辺ごとの罫線", () => {
  it("指定が無ければ罫線の配列をそのまま返す", () => {
    const layout = computeLayoutFromDefinition(definitionWith())
    expect(
      applyCellBorderStyles(layout.lines, layout.cells, [
        ...definitionWith().majorQuestions,
      ])
    ).toBe(layout.lines)
  })

  it("「なし」の辺は、その欄に重なる区間だけ罫線が消える", () => {
    const before = computeLayoutFromDefinition(definitionWith())
    const after = computeLayoutFromDefinition(
      definitionWith({ sub1: { bottom: "none" } })
    )
    const cell = answerCell(after.cells, [0, 0])
    const bottom = cell.y + cell.height

    expect(
      horizontalLinesOn(before.lines, bottom, cell.x, cell.x + cell.width)
    ).not.toHaveLength(0)
    expect(
      horizontalLinesOn(after.lines, bottom, cell.x, cell.x + cell.width)
    ).toHaveLength(0)
    // 番号列の下（欄の外）の区切りは残る
    expect(
      horizontalLinesOn(after.lines, bottom, cell.x - 5, cell.x)
    ).not.toHaveLength(0)
    // ほかの辺は変わらない
    expect(
      verticalLinesOn(after.lines, cell.x + cell.width, cell.y, bottom)
    ).toEqual(
      verticalLinesOn(before.lines, cell.x + cell.width, cell.y, bottom)
    )
  })

  it("線種を選んだ辺は、その欄に重なる区間だけ線種が変わる（枝問）", () => {
    const after = computeLayoutFromDefinition(
      definitionWith({ branch2: { right: "dashed", top: "dotted" } })
    )
    const cell = answerCell(after.cells, [0, 1, 1])
    const right = cell.x + cell.width

    const rightLines = verticalLinesOn(
      after.lines,
      right,
      cell.y,
      cell.y + cell.height
    )
    expect(rightLines.length).toBeGreaterThan(0)
    for (const line of rightLines) {
      expect(line.style).toBe("dashed")
      expect(Math.min(line.y1, line.y2)).toBeGreaterThanOrEqual(cell.y - EPS)
      expect(Math.max(line.y1, line.y2)).toBeLessThanOrEqual(
        cell.y + cell.height + EPS
      )
    }
    const topLines = horizontalLinesOn(
      after.lines,
      cell.y,
      cell.x,
      cell.x + cell.width
    )
    expect(topLines.length).toBeGreaterThan(0)
    expect(new Set(topLines.map((line) => line.style))).toEqual(
      new Set(["dotted"])
    )
    // 外枠の右辺のうち、欄の外の部分は外枠の線種のまま
    const outsideRight = verticalLinesOn(after.lines, right, 0, cell.y)
    expect(outsideRight.length).toBeGreaterThan(0)
    for (const line of outsideRight) expect(line.style).toBe("solid")
  })

  it("複数ページのレイアウト（PDF 出力が使う）にも同じ指定が効く", () => {
    const multiLayout = computeMultiPageLayoutFromDefinition(
      definitionWith({ sub1: { bottom: "none" } })
    )
    const page = multiLayout.pages[0]
    const cell = answerCell(page.cells, [0, 0])
    expect(
      horizontalLinesOn(
        page.lines,
        cell.y + cell.height,
        cell.x,
        cell.x + cell.width
      )
    ).toHaveLength(0)
  })

  it("縦書きの用紙では、紙の上の向きで辺を指す", () => {
    const layout = computeLayoutFromDefinition(
      definitionWith({ verticalLayout: true, sub1: { top: "none" } })
    )
    const cell = answerCell(layout.cells, [0, 0])
    expect(
      horizontalLinesOn(layout.lines, cell.y, cell.x, cell.x + cell.width)
    ).toHaveLength(0)
  })

  it("補正用マークの位置と大きさは変わらない", () => {
    const before = computeMultiPageLayoutFromDefinition(definitionWith())
    const after = computeMultiPageLayoutFromDefinition(
      definitionWith({
        sub1: { top: "none", bottom: "none", left: "none", right: "none" },
      })
    )
    expect(after.pages.map((page) => page.omrMarkerPositions)).toEqual(
      before.pages.map((page) => page.omrMarkerPositions)
    )
  })
})
