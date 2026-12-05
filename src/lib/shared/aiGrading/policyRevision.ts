/**
 * 採点の方針（先生ごとのメモリ）を、先生の頼みに沿って AI に書き直させる（docs/vlm-grading-design.md §11）。
 *
 * - 送るのは**方針の文と先生の頼みだけ**。答案・生徒・試験の情報は送らない
 * - AI が返すのは「書き直した後の方針の一覧」の案。保存するのは先生が適用したときだけ
 * - 既にある方針は番号（1 から）で示し、id は送らない。案の各行は、元にした方針の番号（新しい方針は 0）を持つ
 */

import type { GradingJsonSchema } from "./gradingSchema"

/** この画面でのやり取り1往復（続けて頼むときに送る） */
export interface PolicyRevisionTurn {
  request: string
  reply: string
}

/** 頼んだときの方針の文（並び順） */
export interface PolicyRevisionSource {
  policyTexts: readonly string[]
  request: string
  /** この画面でのこれまでのやり取り（古い順） */
  history: readonly PolicyRevisionTurn[]
}

export const POLICY_REVISION_SYSTEM_TEXT = [
  "あなたは、先生が AI採点で使う「採点の方針」の一覧を整える手伝いをします。",
  "採点の方針は、先生が AI に採点を頼むときに毎回添える短い決まりです（例：「誤字は1字までなら正答にする」）。",
  "先生の頼みに沿って一覧を書き直し、書き直した後の一覧全体を返してください。頼まれていない方針は、文を変えずにそのまま残してください。",
  "1つの方針は1文か2文の短い日本語にします。似た方針はまとめ、食い違う方針があれば reply で先生に伝えてください。",
  "reply には、何をどう変えたかを先生に1〜3文で伝えます。頼みが方針の変更でなければ、一覧は変えずに reply で答えてください。",
].join("\n")

export function buildPolicyRevisionText(source: PolicyRevisionSource): string {
  const lines = ["## 今の採点の方針"]
  if (source.policyTexts.length === 0) {
    lines.push("（まだありません）")
  } else {
    source.policyTexts.forEach((text, index) => {
      lines.push(`${index + 1}. ${text}`)
    })
  }
  if (source.history.length > 0) {
    lines.push("", "## これまでのやり取り")
    source.history.forEach((turn) => {
      lines.push(`先生：${turn.request}`, `あなた：${turn.reply}`)
    })
  }
  lines.push(
    "",
    "## 先生の頼み",
    source.request.trim(),
    "",
    "## 返し方",
    "policies に書き直した後の一覧を並び順に入れます。各行の basedOn は、元にした今の方針の番号（新しく足す方針は 0）です。消す方針は一覧に入れません。"
  )
  return lines.join("\n")
}

export const POLICY_REVISION_SCHEMA: GradingJsonSchema = {
  type: "object",
  properties: {
    reply: { type: "string", description: "先生への返事" },
    policies: {
      type: "array",
      items: {
        type: "object",
        properties: {
          basedOn: {
            type: "integer",
            description: "元にした今の方針の番号（新しい方針は 0）",
          },
          text: { type: "string", description: "方針の文" },
        },
        required: ["basedOn", "text"],
        additionalProperties: false,
      },
    },
  },
  required: ["reply", "policies"],
  additionalProperties: false,
}

/** 書き直した後の方針1つ。policyIndex は元にした方針の添字（新しい方針は null） */
export interface RevisedPolicy {
  policyIndex: number | null
  text: string
}

export type PolicyRevisionValidation =
  | { ok: true; reply: string; policies: RevisedPolicy[] }
  | { ok: false; reason: string }

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

/**
 * AI の返した案を確かめる。番号が範囲の外・同じ方針を2度元にする・空の文は受け取らない
 */
export function validatePolicyRevisionResponse(
  parsedJson: unknown,
  policyCount: number
): PolicyRevisionValidation {
  if (!isRecord(parsedJson) || !Array.isArray(parsedJson.policies)) {
    return { ok: false, reason: "AI の返事を読めませんでした" }
  }
  const reply =
    typeof parsedJson.reply === "string" ? parsedJson.reply.trim() : ""
  const usedIndexes = new Set<number>()
  const policies: RevisedPolicy[] = []
  for (const candidate of parsedJson.policies) {
    if (!isRecord(candidate)) {
      return { ok: false, reason: "AI の返した方針の形が違います" }
    }
    const text = typeof candidate.text === "string" ? candidate.text.trim() : ""
    const basedOn = candidate.basedOn
    if (text === "") {
      return { ok: false, reason: "AI が空の方針を返しました" }
    }
    if (
      typeof basedOn !== "number" ||
      !Number.isInteger(basedOn) ||
      basedOn < 0 ||
      basedOn > policyCount
    ) {
      return { ok: false, reason: "AI が知らない方針の番号を返しました" }
    }
    const policyIndex = basedOn === 0 ? null : basedOn - 1
    if (policyIndex !== null) {
      if (usedIndexes.has(policyIndex)) {
        return { ok: false, reason: "AI が同じ方針を2度使いました" }
      }
      usedIndexes.add(policyIndex)
    }
    policies.push({ policyIndex, text })
  }
  return { ok: true, reply, policies }
}
