/**
 * メモリの見直し（docs/vlm-grading-design.md §3-4c）の指示と検証。
 * - 送る文は、メモリ・挙がった文・試験と設問の名前・断った案だけ
 * - 変更の番号は今のメモリの範囲の中、同じメモリを2度変えない
 */

import { describe, expect, it } from "vitest"

import {
  buildMemoryUpdateText,
  MEMORY_CONSOLIDATE_THRESHOLD,
  validateMemoryUpdateResponse,
} from "@/lib/shared/aiGrading/memoryUpdate"

describe("メモリの見直しの文", () => {
  const base = {
    memoryTexts: ["白紙は無答にする"],
    sourceText: "誤字は1字まで許す",
    trigger: "ai" as const,
    examName: "2学期期末 国語",
    questionLabels: ["問3"],
    dismissedTexts: ["漢字のとめ・はねは問わない"],
  }

  it("今のメモリ・どこで決めたか・挙がった文・断った案を入れる", () => {
    const text = buildMemoryUpdateText(base)
    expect(text).toContain("1. 白紙は無答にする")
    expect(text).toContain("試験: 2学期期末 国語")
    expect(text).toContain("設問: 問3")
    expect(text).toContain("誤字は1字まで許す")
    expect(text).toContain("- 漢字のとめ・はねは問わない")
    expect(text).not.toContain("件以下になるよう減らして")
  })

  it("メモリが多くなったら、まとめて減らすよう頼む", () => {
    const text = buildMemoryUpdateText({
      ...base,
      memoryTexts: Array.from(
        { length: MEMORY_CONSOLIDATE_THRESHOLD + 1 },
        (_, index) => `決まり${index + 1}`
      ),
    })
    expect(text).toContain(
      `${MEMORY_CONSOLIDATE_THRESHOLD}件以下になるよう減らして`
    )
  })
})

describe("メモリの見直しの検証", () => {
  it("追加・書き換え・削除を受け取る", () => {
    const result = validateMemoryUpdateResponse(
      {
        reply: "食い違う決まりを書き換えました。",
        changes: [
          { action: "add", number: 0, text: "新しい決まり" },
          { action: "update", number: 1, text: "書き換えた決まり" },
          { action: "remove", number: 2, text: "" },
        ],
      },
      2
    )
    expect(result).toEqual({
      ok: true,
      reply: "食い違う決まりを書き換えました。",
      changes: [
        { action: "add", policyIndex: null, text: "新しい決まり" },
        { action: "update", policyIndex: 0, text: "書き換えた決まり" },
        { action: "remove", policyIndex: 1, text: "" },
      ],
    })
  })

  it("範囲の外の番号・同じメモリの2度の変更・空の文は断る", () => {
    expect(
      validateMemoryUpdateResponse(
        { reply: "", changes: [{ action: "update", number: 3, text: "x" }] },
        2
      ).ok
    ).toBe(false)
    expect(
      validateMemoryUpdateResponse(
        {
          reply: "",
          changes: [
            { action: "update", number: 1, text: "x" },
            { action: "remove", number: 1, text: "" },
          ],
        },
        2
      ).ok
    ).toBe(false)
    expect(
      validateMemoryUpdateResponse(
        { reply: "", changes: [{ action: "add", number: 0, text: " " }] },
        2
      ).ok
    ).toBe(false)
  })
})
