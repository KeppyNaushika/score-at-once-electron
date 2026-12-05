/**
 * AI採点の指示と、返させる JSON の形・検証（docs/vlm-grading-design.md）。
 *
 * 設問1問分の答案を、番号を付けた一覧画像にして一度に送り、全員分を同じ流れの中で判定させる。
 * 答案を文字に変えてから判断し直させる段は作らない（解釈を解釈すると採点基準がぶれる）。
 * 判断の割れるものは、先生への「確認」（Claude Code の選択肢の形）として返させる。
 *
 * 答案は番号（1〜N）だけで識別させ、氏名・生徒番号は送らない。番号と受験者の対応は main が持つ。
 * 同じ入力からは同じ文になるよう、時刻・id（類型の id を除く）・氏名を入れない。
 */

import { SCORING_METHODS, type ScoringMethod } from "@/types/rubric.types"
import type { ScoringStatus } from "@/types/scoringStatus.types"

import type { GradingJsonSchema } from "./gradingSchema"
import {
  formatScaleLevelsSection,
  type ScaleLevelForPrompt,
} from "./scaleLevelsText"

/** 判定に使える状態（類型方式でない設問）。保留は先生が確認で選んだときだけ付く */
const POINT_JUDGMENT_STATUSES = [
  "correct",
  "partial",
  "incorrect",
  "no_answer",
] as const satisfies readonly ScoringStatus[]

/** 判定に使える状態（類型方式の設問） */
const SCALE_JUDGMENT_STATUSES = [
  "evaluated",
  "no_answer",
] as const satisfies readonly ScoringStatus[]

/** 確認の選択肢で付けられる状態。判定の状態に「保留」を足したもの */
const optionStatusesOf = (
  scoringMethod: ScoringMethod
): readonly ScoringStatus[] => [...judgmentStatusesOf(scoringMethod), "pending"]

const judgmentStatusesOf = (
  scoringMethod: ScoringMethod
): readonly ScoringStatus[] =>
  scoringMethod === "scale" ? SCALE_JUDGMENT_STATUSES : POINT_JUDGMENT_STATUSES

/** 指示を組む材料（設問1つ） */
export interface QuestionGradingContext {
  /** 設問の名前（「1-(1)」など） */
  questionLabel: string
  scoringMethod: ScoringMethod
  /** 配点（類型方式なら null） */
  points: number | null
  /** 類型方式の設問の類型（ほかの方式なら空） */
  scaleLevels: readonly ScaleLevelForPrompt[]
  /** 模範解答の画像を付けるか */
  hasModelAnswerImage: boolean
  /** 添付した資料の画像の枚数 */
  materialCount: number
  /** 先生が書いた「採点で気をつけてほしいこと」 */
  notes: string
  /** 送る採点の方針（1行に1つ） */
  policyText: string
  /** 採点方式の変更を提案してよいか（先生が設定で断っていれば false） */
  allowMethodSuggestion: boolean
  /** 部分点の刻み（点） */
  partialScoreStep: number
}

/** AI の役目と答え方。どの設問にも同じ文 */
export const QUESTION_GRADING_SYSTEM_TEXT = [
  "あなたは中学校・高校の先生の採点を手伝います。",
  "設問1問分の答案を一覧画像でまとめて見て、全員分を同じ基準で判定します。",
  "",
  "## 画像の見方",
  "- 一覧画像では、青い帯の数字が答案の番号で、その下がその答案の解答欄です。",
  "- 解答欄はスキャンのずれに備えて広めに切り出してあるので、隣の欄の文字が写ることがあります。この設問の欄の中身だけを見てください。",
  "- 模範解答の画像は、同じ欄を模範解答の用紙から同じ広さで切り出したものです。",
  "",
  "## 判定のしかた",
  "- 全員分を見比べてから判定し、同じような答案には同じ判定を付けてください。",
  "- 模範解答・添付の資料・採点の方針・先生が書いた注意に従ってください。採点の方針と先生の注意は、ほかの一般的な採点の習慣より優先します。",
  "- 迷っても保留にはせず、模範解答・資料・方針に照らして最も妥当な判定を付けてください。字が読みにくいときは、最も妥当な読みで判定してください。",
  "- 白紙、または消した跡だけの答案は無答（no_answer）にします。",
  "- 判定には、答案から読み取ったことと、配点理由を付けてください。配点理由は、なぜその判定にしたかを先生が読んで分かるように書きます。部分点や誤答なら、何が足りないか、どこで誤ったかを書きます。",
  "",
  "## 先生への確認",
  "- 採点の方針や資料からは決めきれず、判断が割れるものだけを、先生への確認にします。無ければ確認は空で構いません。",
  "- 同じ理由で迷う答案は1つの確認にまとめます。",
  "- 確認には、短い見出し、問い（「この◯件はどう扱いますか。」の形）、2〜4個の選択肢を付けます。おすすめの選択肢があれば先頭に置き、recommended を true にします。",
  "- 選択肢の名前は「〜にする」の形で、名前だけで何をどう判定するかが分かるようにし、説明は「〜と判定します。」の形で1文にします。",
  "- 字が読み取れず判断できないものに限り、保留（pending）にする選択肢を入れてもかまいません。",
  "- 確認に出した答案にも判定を付けてください。その判定は、おすすめの選択肢（無ければ最初の選択肢）と同じにします。",
].join("\n")

/**
 * AI が付ける部分点の刻み（点）。設問ごとに先生が選ぶ（既定は「既定値」の設定）。
 * 手で入れる部分点は小数2桁までなので、0.01 より細かくはしない
 */
export const PARTIAL_SCORE_STEPS = [1, 0.5, 0.1, 0.01] as const
export type PartialScoreStep = (typeof PARTIAL_SCORE_STEPS)[number]

export function toPartialScoreStep(candidate: unknown): PartialScoreStep {
  return PARTIAL_SCORE_STEPS.find((step) => step === Number(candidate)) ?? 1
}

export function isPartialScoreStep(
  candidate: unknown
): candidate is PartialScoreStep {
  return PARTIAL_SCORE_STEPS.some((step) => step === candidate)
}

/** 配点と方式の説明 */
function scoringSection(context: QuestionGradingContext): string {
  if (context.scoringMethod === "scale") {
    return [
      formatScaleLevelsSection(context.scaleLevels) ?? "## 類型",
      "判定は、類型を選んだ答案は evaluated にして scaleLevelId に類型の id を入れ、無答は no_answer にします。score は null にします。",
    ].join("\n")
  }
  return [
    "## 配点",
    `この設問の配点は ${context.points ?? "（未設定）"} 点です。`,
    "判定は correct（満点）・partial（部分点）・incorrect（0点）・no_answer（無答）のどれかです。",
    `部分点のときだけ score に 0 より大きく配点より小さい点（${context.partialScoreStep} 点刻み）を入れ、ほかは null にします。scaleLevelId は null にします。`,
    `部分点の点は ${context.partialScoreStep} 点刻みにします（例：${partialScoreExample(context.partialScoreStep)}）。確認の選択肢の点も同じです。`,
  ].join("\n")
}

const SCORING_METHOD_NAMES: Record<ScoringMethod, string> = {
  points: "正誤方式",
  deduction: "減点方式",
  addition: "加点方式",
  scale: "類型方式",
}

/** 採点方式の変更の提案についての節 */
function methodSuggestionSection(context: QuestionGradingContext): string {
  if (!context.allowMethodSuggestion) {
    return [
      "## 採点方式",
      "採点方式の変更は提案しません。suggestedScoringMethod は none、suggestionReason は空にしてください。",
    ].join("\n")
  }
  return [
    "## 採点方式",
    `この設問の今の採点方式は${SCORING_METHOD_NAMES[context.scoringMethod]}です。`,
    "先生は、一問一答のような設問には正誤方式、レポートのような設問には類型方式（答案を A・B・C などの類型に分ける）、作文や長文の記述には加点方式か減点方式（採点項目にチェックを入れて点を出す）を使います。",
    "答案を見て、今の方式よりほかの方式のほうが先生が判断しやすい（今の方式では答案の差を点に表しにくい）ときだけ、suggestedScoringMethod にその方式（points / deduction / addition / scale）を入れ、suggestionReason に答案のどんな様子からそう考えたかを1〜2文で書いてください。",
    "必要が無ければ、suggestedScoringMethod は none、suggestionReason は空にしてください。たいていの設問では提案は要りません。",
  ].join("\n")
}

/**
 * 書きかけの返事（JSON の途中）から、書き終えた判定の数を数える（進み具合の目安）。
 * 判定の各行は答案の番号 `"answer"` から始まるので、その数を数える
 */
export function countStreamedJudgments(textSnapshot: string): number {
  return textSnapshot.match(/"answer"\s*:/g)?.length ?? 0
}

/** 設問ごとの指示（固定の部分。画像の前に置く） */
export function buildQuestionGradingText(
  context: QuestionGradingContext
): string {
  const sections = [
    `# 設問 ${context.questionLabel}`,
    scoringSection(context),
    "## 送る画像",
    [
      context.hasModelAnswerImage
        ? "- 最初の画像は模範解答です。"
        : "- 模範解答の画像はありません。",
      context.materialCount > 0
        ? `- 続く ${context.materialCount} 枚は、先生が添付した資料（採点基準・問題など）です。`
        : "- 添付の資料はありません。",
      "- そのあとが答案の一覧画像です。",
    ].join("\n"),
  ]
  sections.push(methodSuggestionSection(context))
  const policyText = context.policyText.trim()
  if (policyText !== "") {
    sections.push(["## 採点の方針", policyText].join("\n"))
  }
  const notes = context.notes.trim()
  if (notes !== "") {
    sections.push(["## 先生の注意", notes].join("\n"))
  }
  return sections.join("\n\n")
}

/** 一覧画像に載せた答案の番号の範囲を伝える文（画像の後ろに置く） */
export function buildAnswerRangeText(answerNumbers: readonly number[]): string {
  return [
    `答案は ${answerNumbers.length} 件です（番号 ${answerNumbers.join("・")}）。`,
    "全員分の判定を、番号ごとに1件ずつ返してください。",
  ].join("\n")
}

/** 確認の「その他」で、先生の指示に従って判断し直させる文 */
export function buildRejudgeText(input: {
  confirmationTitle: string
  questionText: string
  teacherInstruction: string
  answerNumbers: readonly number[]
}): string {
  return [
    "## 先生への確認と、先生の答え",
    `確認「${input.confirmationTitle}」: ${input.questionText}`,
    `先生の答え: ${input.teacherInstruction.trim()}`,
    "",
    `この確認に出した答案（番号 ${input.answerNumbers.join("・")}）を、先生の答えに従って判定し直してください。`,
    "確認は返さず、confirmations は空にしてください。",
  ].join("\n")
}

const nullableNumber: GradingJsonSchema = { type: ["number", "null"] }
const nullableString: GradingJsonSchema = { type: ["string", "null"] }

/** 返させる JSON の形 */
export function buildQuestionGradingSchema(
  scoringMethod: ScoringMethod
): GradingJsonSchema {
  const judgment: GradingJsonSchema = {
    type: "object",
    properties: {
      answer: { type: "integer", description: "答案の番号" },
      reading: {
        type: "string",
        description: "答案から読み取ったこと（書いてある答え・式）",
      },
      status: { type: "string", enum: [...judgmentStatusesOf(scoringMethod)] },
      score: nullableNumber,
      scaleLevelId: nullableString,
      reason: { type: "string", description: "配点理由" },
    },
    required: [
      "answer",
      "reading",
      "status",
      "score",
      "scaleLevelId",
      "reason",
    ],
    additionalProperties: false,
  }
  const option: GradingJsonSchema = {
    type: "object",
    properties: {
      label: { type: "string", description: "選択肢の名前（〜にする）" },
      description: { type: "string", description: "説明（〜と判定します。）" },
      recommended: { type: "boolean" },
      status: { type: "string", enum: [...optionStatusesOf(scoringMethod)] },
      score: nullableNumber,
      scaleLevelId: nullableString,
    },
    required: [
      "label",
      "description",
      "recommended",
      "status",
      "score",
      "scaleLevelId",
    ],
    additionalProperties: false,
  }
  const confirmation: GradingJsonSchema = {
    type: "object",
    properties: {
      title: { type: "string", description: "短い見出し" },
      question: { type: "string", description: "問いの文" },
      answers: {
        type: "array",
        items: { type: "integer" },
        description: "確認に出す答案の番号",
      },
      options: { type: "array", items: option },
    },
    required: ["title", "question", "answers", "options"],
    additionalProperties: false,
  }
  return {
    type: "object",
    properties: {
      judgments: { type: "array", items: judgment },
      confirmations: { type: "array", items: confirmation },
      suggestedScoringMethod: {
        type: "string",
        enum: ["none", ...SCORING_METHODS],
        description: "採点方式の変更の提案（要らなければ none）",
      },
      suggestionReason: { type: "string", description: "提案の理由" },
    },
    required: [
      "judgments",
      "confirmations",
      "suggestedScoringMethod",
      "suggestionReason",
    ],
    additionalProperties: false,
  }
}

/** 判定・選択肢で付く点（検証を通したもの） */
export interface GradingVerdict {
  status: ScoringStatus
  /** 部分点（partial）のときの点。ほかは null */
  partialScore: number | null
  /** 類型（evaluated）のときの類型の id。ほかは null */
  scaleLevelId: string | null
}

export interface ValidatedJudgment extends GradingVerdict {
  answerNumber: number
  reading: string
  reason: string
}

export interface ValidatedConfirmationOption extends GradingVerdict {
  label: string
  description: string
  recommended: boolean
}

export interface ValidatedConfirmation {
  title: string
  questionText: string
  answerNumbers: number[]
  options: ValidatedConfirmationOption[]
}

/** AI からの採点方式の変更の提案 */
export interface MethodSuggestion {
  method: ScoringMethod
  reason: string
}

export type QuestionGradingValidation =
  | {
      ok: true
      judgments: ValidatedJudgment[]
      confirmations: ValidatedConfirmation[]
      /** 採点方式の変更の提案（無い・断っている・今と同じ方式なら null） */
      methodSuggestion: MethodSuggestion | null
    }
  | { ok: false; reasons: string[] }

/** 検証が読む設問の値 */
export interface QuestionGradingRules {
  scoringMethod: ScoringMethod
  points: number | null
  /** 類型方式の設問の類型の id（送った一覧） */
  scaleLevelIds: readonly string[]
  /** 送った答案の番号（全員分の判定がそろっているかを見る） */
  answerNumbers: readonly number[]
  /** 確認を受け付けるか（判断し直しでは受け付けない） */
  acceptsConfirmations: boolean
  /** 採点方式の変更の提案を受け付けるか（断っている・判断し直しなら false） */
  acceptsMethodSuggestion: boolean
  /** 部分点の刻み（点） */
  partialScoreStep: number
}

const isRecord = (candidate: unknown): candidate is Record<string, unknown> =>
  typeof candidate === "object" &&
  candidate !== null &&
  !Array.isArray(candidate)

/** 点が刻みの倍数か（浮動小数の誤差は許す） */
const isMultipleOfStep = (score: number, step: number) =>
  Math.abs(score / step - Math.round(score / step)) < 1e-6

/** 刻みの例（指示に添える） */
function partialScoreExample(step: number): string {
  return [1, 2, 3]
    .map((times) => `${Number((step * times).toFixed(2))}`)
    .join("・")
}

/** 判定・選択肢の点を確かめる。合わなければ理由の文 */
function verdictOf(
  record: Record<string, unknown>,
  allowedStatuses: readonly ScoringStatus[],
  rules: QuestionGradingRules,
  where: string
): GradingVerdict | string {
  const verdictStatus = allowedStatuses.find(
    (allowedStatus) => allowedStatus === record.status
  )
  if (verdictStatus === undefined) {
    return `${where}: 判定「${String(record.status)}」は使えません`
  }
  if (verdictStatus === "evaluated") {
    const scaleLevelId = record.scaleLevelId
    if (
      typeof scaleLevelId !== "string" ||
      !rules.scaleLevelIds.includes(scaleLevelId)
    ) {
      return `${where}: 類型の id が一覧にありません`
    }
    return { status: verdictStatus, partialScore: null, scaleLevelId }
  }
  if (verdictStatus === "partial") {
    const score = record.score
    if (
      typeof score !== "number" ||
      rules.points === null ||
      score <= 0 ||
      score >= rules.points ||
      !isMultipleOfStep(score, rules.partialScoreStep)
    ) {
      return `${where}: 部分点は 0 より大きく配点より小さい ${rules.partialScoreStep} 点刻みにしてください`
    }
    return { status: verdictStatus, partialScore: score, scaleLevelId: null }
  }
  return { status: verdictStatus, partialScore: null, scaleLevelId: null }
}

const textOf = (candidate: unknown): string =>
  typeof candidate === "string" ? candidate.trim() : ""

/**
 * 返ってきた JSON を確かめる。送った番号の判定が1件ずつそろい、点が設問の方式と配点に合うこと。
 * 確認は、番号が送ったものだけで、選択肢が2〜4個あること（合わない確認は理由に挙げて断る）
 */
export function validateQuestionGradingResponse(
  parsedJson: unknown,
  rules: QuestionGradingRules
): QuestionGradingValidation {
  if (!isRecord(parsedJson))
    return { ok: false, reasons: ["JSON ではありません"] }
  const reasons: string[] = []
  const judgmentStatuses = judgmentStatusesOf(rules.scoringMethod)
  const optionStatuses = optionStatusesOf(rules.scoringMethod)
  const sentNumbers = new Set(rules.answerNumbers)

  const judgments: ValidatedJudgment[] = []
  const seenNumbers = new Set<number>()
  const rawJudgments = Array.isArray(parsedJson.judgments)
    ? parsedJson.judgments
    : []
  for (const rawJudgment of rawJudgments) {
    if (!isRecord(rawJudgment)) continue
    const answerNumber = rawJudgment.answer
    if (typeof answerNumber !== "number" || !sentNumbers.has(answerNumber)) {
      reasons.push(`送っていない番号の判定があります: ${String(answerNumber)}`)
      continue
    }
    if (seenNumbers.has(answerNumber)) {
      reasons.push(`番号 ${answerNumber} の判定が2つあります`)
      continue
    }
    const verdict = verdictOf(
      rawJudgment,
      judgmentStatuses,
      rules,
      `番号 ${answerNumber}`
    )
    if (typeof verdict === "string") {
      reasons.push(verdict)
      continue
    }
    seenNumbers.add(answerNumber)
    judgments.push({
      answerNumber,
      reading: textOf(rawJudgment.reading),
      reason: textOf(rawJudgment.reason),
      ...verdict,
    })
  }
  const missing = rules.answerNumbers.filter(
    (answerNumber) => !seenNumbers.has(answerNumber)
  )
  if (missing.length > 0) {
    reasons.push(`判定が無い番号があります: ${missing.join("・")}`)
  }

  const confirmations: ValidatedConfirmation[] = []
  const rawConfirmations = Array.isArray(parsedJson.confirmations)
    ? parsedJson.confirmations
    : []
  if (!rules.acceptsConfirmations && rawConfirmations.length > 0) {
    reasons.push("判断し直しでは確認を返さないでください")
  }
  if (rules.acceptsConfirmations) {
    rawConfirmations.forEach((rawConfirmation, index) => {
      const where = `確認 ${index + 1}`
      if (!isRecord(rawConfirmation)) return
      const answerNumbers = Array.isArray(rawConfirmation.answers)
        ? [
            ...new Set(
              rawConfirmation.answers.filter(
                (answerNumber): answerNumber is number =>
                  typeof answerNumber === "number"
              )
            ),
          ]
        : []
      if (
        answerNumbers.length === 0 ||
        answerNumbers.some((answerNumber) => !sentNumbers.has(answerNumber))
      ) {
        reasons.push(`${where}: 答案の番号が正しくありません`)
        return
      }
      const rawOptions = Array.isArray(rawConfirmation.options)
        ? rawConfirmation.options
        : []
      if (rawOptions.length < 2 || rawOptions.length > 4) {
        reasons.push(`${where}: 選択肢は2〜4個にしてください`)
        return
      }
      const options: ValidatedConfirmationOption[] = []
      for (const [optionIndex, rawOption] of rawOptions.entries()) {
        if (!isRecord(rawOption)) return
        const verdict = verdictOf(
          rawOption,
          optionStatuses,
          rules,
          `${where} の選択肢 ${optionIndex + 1}`
        )
        if (typeof verdict === "string") {
          reasons.push(verdict)
          return
        }
        const label = textOf(rawOption.label)
        if (label === "") {
          reasons.push(`${where}: 選択肢の名前がありません`)
          return
        }
        options.push({
          label,
          description: textOf(rawOption.description),
          recommended: rawOption.recommended === true,
          ...verdict,
        })
      }
      confirmations.push({
        title: textOf(rawConfirmation.title) || "確認",
        questionText: textOf(rawConfirmation.question),
        answerNumbers,
        options,
      })
    })
  }

  if (reasons.length > 0) return { ok: false, reasons }
  const suggestedMethod = SCORING_METHODS.find(
    (method) => method === parsedJson.suggestedScoringMethod
  )
  const methodSuggestion =
    rules.acceptsMethodSuggestion &&
    suggestedMethod !== undefined &&
    suggestedMethod !== rules.scoringMethod
      ? { method: suggestedMethod, reason: textOf(parsedJson.suggestionReason) }
      : null
  return { ok: true, judgments, confirmations, methodSuggestion }
}
