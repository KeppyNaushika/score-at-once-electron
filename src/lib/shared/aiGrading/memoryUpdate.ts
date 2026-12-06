/**
 * AI採点の会話から、先生の採点の基準をメモリ（先生ごとの採点の決まりの一覧。表は AiGradingPolicy）に反映する
 * （docs/vlm-grading-design.md §3-4c）。
 *
 * - きっかけは2つ。採点の AI が返事の memoryNote に「覚えておく価値がある決まり」を書いたとき（いつ書くかは AI が決める）と、
 *   先生がチャットの発言から「メモリに追加」を選んだとき
 * - 送るのは**メモリの文・挙がった文・試験と設問の名前・先生が断った案だけ**。答案の画像・生徒の情報は送らない
 * - AI が返すのは、今のメモリへの変更（追加・書き換え・削除）。食い違う決まりは書き換え、似た決まりはまとめる
 */

import type { GradingJsonSchema } from "./gradingSchema"

/** メモリの更新の設定（回をまたぐ全体の設定） */
export const AI_MEMORY_UPDATE_MODES = ["auto", "ask", "off"] as const
export type AiMemoryUpdateMode = (typeof AI_MEMORY_UPDATE_MODES)[number]

export function isAiMemoryUpdateMode(
  candidate: unknown
): candidate is AiMemoryUpdateMode {
  return AI_MEMORY_UPDATE_MODES.some((mode) => mode === candidate)
}

/** 設定の選択肢の言い方 */
export const AI_MEMORY_UPDATE_MODE_LABELS: Record<AiMemoryUpdateMode, string> =
  {
    auto: "自動で追加して知らせる",
    ask: "追加するか聞く",
    off: "提案しない",
  }

/** メモリがこの数を超えたら、似た決まりをまとめて短くするよう頼む */
export const MEMORY_CONSOLIDATE_THRESHOLD = 20

export const MEMORY_UPDATE_SYSTEM_TEXT = [
  "あなたは、先生が AI採点で使う「メモリ」を整える手伝いをします。",
  "メモリは、先生の採点の決まりの一覧です（例：「漢字の書き取りでは、とめ・はねの違いは誤りにしない」）。AI採点を始めるときに、先生が選んで AI に添えます。",
  "挙がった決まりを、今のメモリに反映する変更を返してください。",
  "- 1つの決まりは1文か2文の短い日本語にします。ほかの試験でも使えるように、どのような試験・設問で使う決まりかが要るなら添えます（例：「記述の問題では」）。生徒の名前・答案の番号は書きません。",
  "- 今のメモリと同じ内容なら、何も変えません（changes は空）。",
  "- 今のメモリと食い違うなら、新しい決まりに合わせて、その決まりを書き換えるか消します。足して両方を残すことはしません。",
  "- 似た決まりがあれば、1つにまとめます（片方を書き換え、もう片方を消す）。",
  "- 先生が断った案と同じ内容は、足しません。",
  "- 一度きりの扱い・この答案だけの判断は、メモリに残しません。",
  "- 挙がった文に関係しない決まりは、変えません（ただし、まとめるよう頼まれたときを除く）。",
  "reply には、何をどう変えたか（変えなければ、その理由）を先生に1文で伝えます。",
].join("\n")

/** メモリの見直しで送るもの */
export interface MemoryUpdateSource {
  memoryTexts: readonly string[]
  /** 挙がった文（採点の AI が書いた決まり、または先生の発言） */
  sourceText: string
  /** きっかけ（teacher なら、先生が自分で「メモリに追加」を選んだ） */
  trigger: "ai" | "teacher"
  examName: string
  /** 会話の設問（名指していなければ空） */
  questionLabels: readonly string[]
  /** 先生が断った案（同じ回の。古い順） */
  dismissedTexts: readonly string[]
}

export function buildMemoryUpdateText(source: MemoryUpdateSource): string {
  const lines = ["## 今のメモリ"]
  if (source.memoryTexts.length === 0) {
    lines.push("（まだありません）")
  } else {
    source.memoryTexts.forEach((text, index) => {
      lines.push(`${index + 1}. ${text}`)
    })
  }
  lines.push(
    "",
    "## どこで決めたか",
    `試験: ${source.examName}`,
    ...(source.questionLabels.length > 0
      ? [`設問: ${source.questionLabels.join("・")}`]
      : []),
    "",
    source.trigger === "teacher"
      ? "## 先生がメモリに追加するよう選んだ発言"
      : "## 採点の会話で挙がった、覚えておく価値のある決まり",
    source.sourceText.trim()
  )
  if (source.dismissedTexts.length > 0) {
    lines.push(
      "",
      "## 先生が断った案（足さない）",
      ...source.dismissedTexts.map((text) => `- ${text}`)
    )
  }
  lines.push(
    "",
    "## 返し方",
    "changes に変更を並べます。action が add なら number は 0、update と remove なら今のメモリの番号です。remove の text は空にします。"
  )
  if (source.memoryTexts.length > MEMORY_CONSOLIDATE_THRESHOLD) {
    lines.push(
      `今のメモリは ${source.memoryTexts.length}件あり、多くなっています。似た決まり・細かすぎる決まりをまとめて、${MEMORY_CONSOLIDATE_THRESHOLD}件以下になるよう減らしてください（決まりの中身は落とさない）。`
    )
  }
  return lines.join("\n")
}

export const MEMORY_UPDATE_SCHEMA: GradingJsonSchema = {
  type: "object",
  properties: {
    reply: { type: "string", description: "先生への説明（1文）" },
    changes: {
      type: "array",
      items: {
        type: "object",
        properties: {
          action: { type: "string", enum: ["add", "update", "remove"] },
          number: {
            type: "integer",
            description: "今のメモリの番号（add は 0）",
          },
          text: { type: "string", description: "決まりの文（remove は空）" },
        },
        required: ["action", "number", "text"],
        additionalProperties: false,
      },
    },
  },
  required: ["reply", "changes"],
  additionalProperties: false,
}

/** 変更1つ。policyIndex は今のメモリの添字（追加は null） */
export type MemoryChange =
  | { action: "add"; policyIndex: null; text: string }
  | { action: "update"; policyIndex: number; text: string }
  | { action: "remove"; policyIndex: number; text: "" }

export type MemoryUpdateValidation =
  | { ok: true; reply: string; changes: MemoryChange[] }
  | { ok: false; reason: string }

const isRecord = (candidate: unknown): candidate is Record<string, unknown> =>
  typeof candidate === "object" &&
  candidate !== null &&
  !Array.isArray(candidate)

/** AI の返した変更を確かめる。番号が範囲の外・同じ決まりを2度変える・空の文は受け取らない */
export function validateMemoryUpdateResponse(
  parsedJson: unknown,
  memoryCount: number
): MemoryUpdateValidation {
  if (!isRecord(parsedJson) || !Array.isArray(parsedJson.changes)) {
    return { ok: false, reason: "AI の返事を読めませんでした" }
  }
  const reply =
    typeof parsedJson.reply === "string" ? parsedJson.reply.trim() : ""
  const touched = new Set<number>()
  const changes: MemoryChange[] = []
  for (const candidate of parsedJson.changes) {
    if (!isRecord(candidate)) {
      return { ok: false, reason: "AI の返した変更の形が違います" }
    }
    const text = typeof candidate.text === "string" ? candidate.text.trim() : ""
    const number = candidate.number
    if (candidate.action === "add") {
      if (text === "")
        return { ok: false, reason: "AI が空の決まりを返しました" }
      changes.push({ action: "add", policyIndex: null, text })
      continue
    }
    if (candidate.action !== "update" && candidate.action !== "remove") {
      return { ok: false, reason: "AI が知らない変更を返しました" }
    }
    if (
      typeof number !== "number" ||
      !Number.isInteger(number) ||
      number < 1 ||
      number > memoryCount
    ) {
      return { ok: false, reason: "AI が知らないメモリの番号を返しました" }
    }
    const policyIndex = number - 1
    if (touched.has(policyIndex)) {
      return { ok: false, reason: "AI が同じメモリを2度変えました" }
    }
    touched.add(policyIndex)
    if (candidate.action === "remove") {
      changes.push({ action: "remove", policyIndex, text: "" })
    } else {
      if (text === "")
        return { ok: false, reason: "AI が空の決まりを返しました" }
      changes.push({ action: "update", policyIndex, text })
    }
  }
  return { ok: true, reply, changes }
}
