/**
 * 用紙設定の書体（`fonts.family`）が、プレビューと PDF の両方が通る SVG 描画
 * （`AnswerSheetSVGRenderer`）の文字すべてに効くこと。
 *
 * 書体の列は前からあったが、描画は全部の文字にゴシックを固定で書いていた。
 * 既定（ゴシック）の解答用紙の出力は、この設定を描画につなぐ前と同じ値でなければならない。
 */

import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { AnswerSheetSVGRenderer } from "@/components/answer-sheet-builder/components/preview/AnswerSheetSVGRenderer"
import {
  ASB_FONT_FAMILY_OPTIONS,
  createDefaultDefinition,
  createDefaultHeaderField,
  toFontFamilyCss,
} from "@/components/answer-sheet-builder/constants"
import { computeMultiPageLayoutFromDefinition } from "@/components/answer-sheet-builder/hooks/layout/computeMultiPageLayout"
import type { AnswerSheetDefinition } from "@/types/answerSheetDefinition.types"

/** この変更の前に、すべての文字へ固定で書いていた値 */
const LEGACY_FONT_FAMILY_CSS = "'Noto Sans JP', sans-serif"

/** ヘッダー（記入欄・ラベル）・番号・1行の文字・複数行の文字を持つ解答用紙 */
function definitionWithText(family: string): AnswerSheetDefinition {
  const definition = createDefaultDefinition()
  const subQuestion = definition.majorQuestions[0].subQuestions[0]
  return {
    ...definition,
    settings: {
      ...definition.settings,
      fonts: { ...definition.settings.fonts, family },
      spacing: { ...definition.settings.spacing, headerHeight: 20 },
      headerFields: [
        createDefaultHeaderField({ type: "label", label: "数学", order: 0 }),
        createDefaultHeaderField({ type: "field", label: "氏名", order: 1 }),
      ],
    },
    majorQuestions: [
      {
        ...definition.majorQuestions[0],
        subQuestions: [
          {
            ...subQuestion,
            textElements: [
              {
                id: "text-single",
                text: "(答)",
                fontSize: 4,
                horizontalAlign: "left",
                verticalAlign: "bottom",
              },
              {
                id: "text-multi",
                text: "(求める過程)\n続き",
                fontSize: 4,
                horizontalAlign: "left",
                verticalAlign: "top",
              },
            ],
          },
        ],
      },
    ],
  }
}

function renderFirstPage(definition: AnswerSheetDefinition): string {
  const multiLayout = computeMultiPageLayoutFromDefinition(definition)
  const page = multiLayout.pages[0]
  return renderToStaticMarkup(
    <svg xmlns="http://www.w3.org/2000/svg">
      <AnswerSheetSVGRenderer
        layout={{
          pageWidthMm: multiLayout.pageWidthMm,
          pageHeightMm: multiLayout.pageHeightMm,
          cells: page.cells,
          lines: page.lines,
          numberLabels: page.numberLabels,
          omrMarkerPositions: page.omrMarkerPositions,
          headerFields: page.headerFields,
          overflow: false,
          contentHeightMm: multiLayout.pageHeightMm,
        }}
        pageLayout={page}
        renderMode="answer-sheet"
        forPrint
        borderConfig={definition.settings.borderConfig}
        fontFamily={definition.settings.fonts.family}
      />
    </svg>
  )
}

/** 出力に現れる font-family の値（属性と style の両方） */
function fontFamiliesIn(markup: string): string[] {
  const decoded = markup.replaceAll("&#x27;", "'").replaceAll("&quot;", '"')
  const attributes = [...decoded.matchAll(/font-family="([^"]*)"/g)].map(
    (match) => match[1]
  )
  const styles = [...decoded.matchAll(/font-family:([^;"]*)/g)].map((match) =>
    match[1].trim()
  )
  return [...attributes, ...styles]
}

describe("解答用紙の書体", () => {
  it("既定（ゴシック）では、すべての文字がこれまでと同じ font-family で描かれる", () => {
    const families = fontFamiliesIn(
      renderFirstPage(definitionWithText("Noto Sans JP"))
    )
    // 番号2つ・ヘッダー2つ（ラベル・記入欄の見出し）・セル内の文字2つ
    expect(families.length).toBeGreaterThanOrEqual(6)
    expect(new Set(families)).toEqual(new Set([LEGACY_FONT_FAMILY_CSS]))
  })

  it("明朝を選ぶと、番号・ヘッダー・セル内の文字すべてが明朝になる", () => {
    const minchoCss = toFontFamilyCss("Noto Serif JP")
    expect(minchoCss).toMatch(/serif$/)
    expect(minchoCss).not.toBe(LEGACY_FONT_FAMILY_CSS)

    const families = fontFamiliesIn(
      renderFirstPage(definitionWithText("Noto Serif JP"))
    )
    expect(families.length).toBeGreaterThanOrEqual(6)
    expect(new Set(families)).toEqual(new Set([minchoCss]))
  })

  it("選択肢に無い値はゴシックとして描く（古いデータ・手で書き換えた値）", () => {
    expect(toFontFamilyCss("MS Gothic")).toBe(LEGACY_FONT_FAMILY_CSS)
    expect(toFontFamilyCss("")).toBe(LEGACY_FONT_FAMILY_CSS)
  })

  it("ゴシックの選択肢は DB の既定値と同じ値を持つ", () => {
    expect(ASB_FONT_FAMILY_OPTIONS[0].value).toBe(
      createDefaultDefinition().settings.fonts.family
    )
    expect(ASB_FONT_FAMILY_OPTIONS[0].css).toBe(LEGACY_FONT_FAMILY_CSS)
  })
})
