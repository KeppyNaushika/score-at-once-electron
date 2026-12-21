/**
 * 欄の文字の数式（`$…$`・`$$…$$`）を包む枠に、斜体（font-style: italic）が付かないこと。
 *
 * MathJax は自分の書体に無い文字（①などの丸数字・かな）を周りの CSS の書体で描くので、
 * 枠が斜体だとそれらまで斜めになる。数式の外の `*…*` の斜体は、これまでどおり効く。
 *
 * node には window.MathJax が無いので、画面用（`renderSegmentsHtml`）は TeX の文字列を、
 * 印刷用（`renderSegmentsHtmlForPrint`）はフォールバックの span を、枠の CSS ごと書き出す。
 */

import React from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import {
  renderSegmentsHtml,
  renderSegmentsHtmlForPrint,
} from "@/components/answer-sheet-builder/components/preview/svgRenderUtils"
import { parseInlineMarkup } from "@/lib/answer-sheet-builder/inlineMarkupParser"
import type { RenderMode } from "@/types/answerSheetDefinition.types"

const RENDERERS = [
  [
    "画面",
    (text: string, renderMode: RenderMode) =>
      renderSegmentsHtml(parseInlineMarkup(text), renderMode, 5),
  ],
  [
    "印刷",
    (text: string, renderMode: RenderMode) =>
      renderSegmentsHtmlForPrint(parseInlineMarkup(text), renderMode),
  ],
] as const

function markupOf(nodes: React.ReactNode[]): string {
  return renderToStaticMarkup(<>{nodes}</>)
}

/** 書き出した HTML のうち、TeX の文字列 `tex` をそのまま包む span の style */
function styleOfSpanWrapping(markup: string, tex: string): string {
  const match = markup.match(
    new RegExp(
      `<span(?: style="([^"]*)")?>${tex.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&")}</span>`
    )
  )
  if (!match) throw new Error(`span wrapping ${tex} not found in ${markup}`)
  return match[1] ?? ""
}

describe("数式の枠は斜体にしない", () => {
  for (const [name, render] of RENDERERS) {
    it(`インラインの数式（${name}）`, () => {
      const markup = markupOf(render("$x+y=5 ①$", "answer-sheet"))
      expect(styleOfSpanWrapping(markup, "x+y=5 ①")).not.toContain("italic")
    })

    it(`別行立ての数式（${name}）`, () => {
      const markup = markupOf(
        render("$$4x+3y=1880 \\quad \\cdots\\cdots ①$$", "answer-sheet")
      )
      const style = styleOfSpanWrapping(
        markup,
        "4x+3y=1880 \\quad \\cdots\\cdots ①"
      )
      expect(style).not.toContain("italic")
      expect(style).toContain("display:block")
      expect(style).toContain("text-align:center")
    })

    it(`前後が *…* の数式（${name}）。数式の外の文字だけ斜体`, () => {
      const markup = markupOf(render("*a $x$ b*", "answer-sheet"))
      expect(styleOfSpanWrapping(markup, "x")).not.toContain("italic")
      expect(styleOfSpanWrapping(markup, "a ")).toContain("font-style:italic")
      expect(styleOfSpanWrapping(markup, " b")).toContain("font-style:italic")
    })

    it(`模範解答の色は数式の枠にも付く（${name}）`, () => {
      const markup = markupOf(render("||$x$||", "model-answer"))
      const style = styleOfSpanWrapping(markup, "x")
      expect(style).not.toContain("italic")
      expect(style).toContain("color:")
    })
  }
})
