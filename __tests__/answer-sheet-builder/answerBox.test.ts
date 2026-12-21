/**
 * 欄の中の答えの枠（小問・枝問の `answerBox`）。
 *
 * - 枠は欄の角に置き、角で交わる2辺は欄の罫線を共有するので、引くのは残りの2辺だけ
 * - 線種・太さは、小問の欄なら小問の区切り、枝問の欄なら枝問の区切りと同じ
 * - 欄より大きい枠は欄に収める
 * - 枠の無い解答用紙の罫線・セルは1本も変わらない（単一ページ・複数ページ）
 * - DB の列からの読み出しは、角が想定外・寸法が無いか0以下なら枠なし
 */

import type { AsbSubQuestion } from "@prisma/client"
import { describe, expect, it } from "vitest"

import {
  createDefaultBranchQuestion,
  createDefaultDefinition,
  createDefaultMajorQuestion,
  createDefaultSubQuestion,
} from "@/components/answer-sheet-builder/constants"
import { addAnswerBoxLines } from "@/components/answer-sheet-builder/hooks/layout/answerBoxLines"
import { computeLayoutFromDefinition } from "@/components/answer-sheet-builder/hooks/layout/computeLayout"
import { computeMultiPageLayoutFromDefinition } from "@/components/answer-sheet-builder/hooks/layout/computeMultiPageLayout"
import {
  ANSWER_BOX_CORNERS,
  type AnswerBox,
  type AnswerSheetDefinition,
} from "@/types/answerSheetDefinition.types"
import type {
  ComputedCell,
  ComputedLine,
} from "@/types/answerSheetLayout.types"

import { dbAnswerBox } from "../../electron-src/lib/prisma/asbDefinitionConverters"

/** 大問1（小問(1)は高さ4行、(2)は枝問ア・イ）を持つ解答用紙 */
function definitionWith(
  options: { sub1?: AnswerBox; branch2?: AnswerBox } = {}
): AnswerSheetDefinition {
  const definition = createDefaultDefinition()
  const major = createDefaultMajorQuestion("1")
  const sub1 = {
    ...createDefaultSubQuestion("(1)"),
    heightMultiplier: 4,
    answerBox: options.sub1,
  }
  const sub2 = {
    ...createDefaultSubQuestion("(2)"),
    branchQuestions: [
      createDefaultBranchQuestion("ア"),
      { ...createDefaultBranchQuestion("イ"), answerBox: options.branch2 },
    ],
  }
  return {
    ...definition,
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

function answerBoxLinesOf(lines: ComputedLine[]): ComputedLine[] {
  return lines.filter((line) => line.lineType === "answerBox")
}

describe("欄の中の答えの枠", () => {
  it("右下の枠は、欄の右下の角から左の辺と上の辺だけを引く", () => {
    const definition = definitionWith({
      sub1: { corner: "bottom-right", widthMm: 40, heightMm: 10 },
    })
    const layout = computeLayoutFromDefinition(definition)
    const cell = answerCell(layout.cells, [0, 0])
    const right = cell.x + cell.width
    const bottom = cell.y + cell.height
    const boxLines = answerBoxLinesOf(layout.lines)
    expect(boxLines).toHaveLength(2)
    const [leftEdge, topEdge] = boxLines
    expect(leftEdge.x1).toBeCloseTo(right - 40)
    expect(leftEdge.x2).toBeCloseTo(right - 40)
    expect(leftEdge.y1).toBeCloseTo(bottom - 10)
    expect(leftEdge.y2).toBeCloseTo(bottom)
    expect(topEdge.y1).toBeCloseTo(bottom - 10)
    expect(topEdge.y2).toBeCloseTo(bottom - 10)
    expect(topEdge.x1).toBeCloseTo(right - 40)
    expect(topEdge.x2).toBeCloseTo(right)
  })

  it("4つの角それぞれで、欄の内側に入る2辺だけを引く", () => {
    const cell: ComputedCell = {
      ...answerCell(
        computeLayoutFromDefinition(definitionWith()).cells,
        [0, 0]
      ),
      x: 10,
      y: 20,
      width: 100,
      height: 50,
    }
    const definition = createDefaultDefinition()
    const expected = {
      "bottom-right": { x: 80, y: 60 },
      "bottom-left": { x: 40, y: 60 },
      "top-right": { x: 80, y: 30 },
      "top-left": { x: 40, y: 30 },
    } as const
    for (const corner of ANSWER_BOX_CORNERS) {
      const majorQuestion = definitionWith({
        sub1: { corner, widthMm: 30, heightMm: 10 },
      }).majorQuestions
      const [verticalEdge, horizontalEdge] = addAnswerBoxLines(
        [],
        [cell],
        majorQuestion,
        definition.settings.borderConfig
      )
      expect(verticalEdge.x1).toBeCloseTo(expected[corner].x)
      expect(horizontalEdge.y1).toBeCloseTo(expected[corner].y)
      // 横の辺は枠の幅いっぱい、縦の辺は枠の高さいっぱい
      expect(Math.abs(horizontalEdge.x2 - horizontalEdge.x1)).toBeCloseTo(30)
      expect(Math.abs(verticalEdge.y2 - verticalEdge.y1)).toBeCloseTo(10)
    }
  })

  it("線種と太さは、小問の欄なら小問の区切り、枝問の欄なら枝問の区切りと同じ", () => {
    const definition = definitionWith({
      sub1: { corner: "bottom-right", widthMm: 30, heightMm: 8 },
      branch2: { corner: "bottom-right", widthMm: 20, heightMm: 5 },
    })
    const borderConfig = {
      ...definition.settings.borderConfig,
      subDivider: "dashed" as const,
      subDividerWidth: 0.25,
      branchDivider: "dotted" as const,
      branchDividerWidth: 0.15,
    }
    const layout = computeLayoutFromDefinition({
      ...definition,
      settings: { ...definition.settings, borderConfig },
    })
    const boxLines = answerBoxLinesOf(layout.lines)
    expect(boxLines).toHaveLength(4)
    expect(boxLines.map((line) => [line.style, line.strokeWidth])).toEqual([
      ["dashed", 0.25],
      ["dashed", 0.25],
      ["dotted", 0.15],
      ["dotted", 0.15],
    ])
  })

  it("欄より大きい枠は欄に収め、欄の罫線と重なる辺は引かない", () => {
    const layoutWith = (answerBox: AnswerBox) => {
      const layout = computeLayoutFromDefinition(
        definitionWith({ branch2: answerBox })
      )
      return {
        cell: answerCell(layout.cells, [0, 1, 1]),
        boxLines: answerBoxLinesOf(layout.lines),
      }
    }

    // 幅いっぱい: 縦の辺は欄の左の罫線と重なるので、横の辺だけ（欄の幅いっぱい）
    const wide = layoutWith({
      corner: "bottom-right",
      widthMm: 500,
      heightMm: 2,
    })
    expect(wide.boxLines).toHaveLength(1)
    const [horizontalEdge] = wide.boxLines
    expect(horizontalEdge.y1).toBeCloseTo(wide.cell.y + wide.cell.height - 2)
    expect(horizontalEdge.y2).toBeCloseTo(horizontalEdge.y1)
    expect(horizontalEdge.x1).toBeCloseTo(wide.cell.x)
    expect(horizontalEdge.x2).toBeCloseTo(wide.cell.x + wide.cell.width)

    // 高さいっぱい: 横の辺は欄の上の罫線と重なるので、縦の辺だけ（欄の高さいっぱい）
    const tall = layoutWith({
      corner: "bottom-right",
      widthMm: 5,
      heightMm: 500,
    })
    expect(tall.boxLines).toHaveLength(1)
    const [verticalEdge] = tall.boxLines
    expect(verticalEdge.x1).toBeCloseTo(tall.cell.x + tall.cell.width - 5)
    expect(verticalEdge.x2).toBeCloseTo(verticalEdge.x1)
    expect(verticalEdge.y1).toBeCloseTo(tall.cell.y)
    expect(verticalEdge.y2).toBeCloseTo(tall.cell.y + tall.cell.height)

    // 幅も高さもいっぱい: 枠は欄そのものなので、線を足さない
    expect(
      layoutWith({ corner: "bottom-right", widthMm: 500, heightMm: 500 })
        .boxLines
    ).toEqual([])
  })

  it("縦書きの用紙でも、角は印刷した紙の上の向き（単一ページ・複数ページ）", () => {
    const widthMm = 12
    const heightMm = 30
    for (const corner of ANSWER_BOX_CORNERS) {
      const horizontal = definitionWith({
        sub1: { corner, widthMm, heightMm },
      })
      const definition: AnswerSheetDefinition = {
        ...horizontal,
        settings: { ...horizontal.settings, verticalLayout: true },
      }
      const single = computeLayoutFromDefinition(definition)
      const cell = answerCell(single.cells, [0, 0])
      const isRight = corner.endsWith("right")
      const isBottom = corner.startsWith("bottom")
      const innerX = isRight ? cell.x + cell.width - widthMm : cell.x + widthMm
      const innerY = isBottom
        ? cell.y + cell.height - heightMm
        : cell.y + heightMm
      const boxTop = isBottom ? innerY : cell.y
      const boxLeft = isRight ? innerX : cell.x

      const boxLines = answerBoxLinesOf(single.lines)
      expect(boxLines).toHaveLength(2)
      const [verticalEdge, horizontalEdge] = boxLines
      expect(verticalEdge.x1).toBeCloseTo(innerX)
      expect(verticalEdge.x2).toBeCloseTo(innerX)
      expect(verticalEdge.y1).toBeCloseTo(boxTop)
      expect(verticalEdge.y2).toBeCloseTo(boxTop + heightMm)
      expect(horizontalEdge.y1).toBeCloseTo(innerY)
      expect(horizontalEdge.y2).toBeCloseTo(innerY)
      expect(horizontalEdge.x1).toBeCloseTo(boxLeft)
      expect(horizontalEdge.x2).toBeCloseTo(boxLeft + widthMm)

      const [firstPage] = computeMultiPageLayoutFromDefinition(definition).pages
      expect(answerBoxLinesOf(firstPage.lines)).toEqual(boxLines)
    }
  })

  it("枠のある欄でも、セルと枠以外の罫線は枠の無いときと同じ（単一ページ・複数ページ）", () => {
    const withoutBox = definitionWith()
    // id は作るたびに変わるので、同じ木に枠だけ足す
    const [major] = withoutBox.majorQuestions
    const [sub1, ...otherSubs] = major.subQuestions
    const withBox: AnswerSheetDefinition = {
      ...withoutBox,
      majorQuestions: [
        {
          ...major,
          subQuestions: [
            {
              ...sub1,
              answerBox: { corner: "bottom-right", widthMm: 40, heightMm: 10 },
            },
            ...otherSubs,
          ],
        },
      ],
    }
    const single = computeLayoutFromDefinition(withBox)
    const singleReference = computeLayoutFromDefinition(withoutBox)
    expect(single.cells).toEqual(singleReference.cells)
    expect(
      single.lines.filter((line) => line.lineType !== "answerBox")
    ).toEqual(singleReference.lines)

    const multiPage = computeMultiPageLayoutFromDefinition(withBox)
    const multiPageReference = computeMultiPageLayoutFromDefinition(withoutBox)
    multiPage.pages.forEach((page, pageIndex) => {
      const referencePage = multiPageReference.pages[pageIndex]
      expect(page.cells).toEqual(referencePage.cells)
      expect(
        page.lines.filter((line) => line.lineType !== "answerBox")
      ).toEqual(referencePage.lines)
      expect(answerBoxLinesOf(page.lines)).toHaveLength(2)
    })
  })

  it("枠の無い解答用紙では、罫線の配列をそのまま返す", () => {
    const definition = definitionWith()
    const layout = computeLayoutFromDefinition(definition)
    expect(
      addAnswerBoxLines(
        layout.lines,
        layout.cells,
        definition.majorQuestions,
        definition.settings.borderConfig
      )
    ).toBe(layout.lines)
  })
})

describe("DB の列からの読み出し", () => {
  const columns = (
    overrides: Partial<
      Pick<
        AsbSubQuestion,
        "answerBoxCorner" | "answerBoxWidthMm" | "answerBoxHeightMm"
      >
    >
  ) => ({
    answerBoxCorner: "bottom-right",
    answerBoxWidthMm: 40,
    answerBoxHeightMm: 10,
    ...overrides,
  })

  it("4つの角は、そのまま読める", () => {
    for (const corner of ANSWER_BOX_CORNERS) {
      expect(dbAnswerBox(columns({ answerBoxCorner: corner }))).toEqual({
        corner,
        widthMm: 40,
        heightMm: 10,
      })
    }
  })

  it("角が無い・想定外、寸法が無い・0以下なら枠なし", () => {
    expect(dbAnswerBox(columns({ answerBoxCorner: null }))).toBeUndefined()
    expect(dbAnswerBox(columns({ answerBoxCorner: "middle" }))).toBeUndefined()
    expect(dbAnswerBox(columns({ answerBoxWidthMm: null }))).toBeUndefined()
    expect(dbAnswerBox(columns({ answerBoxHeightMm: 0 }))).toBeUndefined()
    expect(dbAnswerBox(columns({ answerBoxWidthMm: -1 }))).toBeUndefined()
  })
})
