/**
 * AI が判断している設問の進み具合と、確認のやり取りの読み方（docs/vlm-grading-design.md §3-4）。
 * main は行をそのまま返し、ここで読む（計算は renderer 側）。
 *
 * 進み具合は依頼の行（状態・送った答案の対応表）から読み、Anthropic のその場の送信なら、
 * 届いている途中の返事の様子（`aiGrading:progress` の stream。DB には無い）を重ねる。
 */

import type { AiGradingStreamProgress } from "@/types/aiGrading.types"
import { toScoringStatus } from "@/types/scoringStatus.types"

import {
  type AiGradingConfirmationRow,
  type AiGradingQuestionRow,
  proposalsOfQuestion,
  verdictLabel,
} from "./aiProposals"

/** 判断している設問の段階 */
type AiProgressStage =
  /** 答案の一覧画像を作っている（依頼をまだ作っていない） */
  | "building"
  /** 同時に送る数の上限で、送る順番を待っている */
  | "waiting"
  /** 送った。AI が考えている（判定はまだ書いていない） */
  | "thinking"
  /** AI が判定を書いている */
  | "writing"
  /** バッチに預けて、結果を待っている */
  | "batch"

export interface AiQuestionProgress {
  stage: AiProgressStage
  /** 確認の「その他」で判断し直しているか */
  rejudging: boolean
  /** 何回目の依頼か（1 から）と、依頼の数（判断し直しは 1） */
  requestOrder: number
  requestCount: number
  /** 送った答案の数 */
  answerCount: number
  /** 書き終えた判定の数と、その依頼の答案の数（判定を書いているときだけ） */
  judged: { count: number; total: number } | null
  /** 今の段階が始まった時刻（経過時間に使う） */
  startedAt: Date
}

const ACTIVE_REQUEST_STATUSES = new Set(["queued", "in_progress"])

/** 判断している設問の進み具合（判断していなければ null） */
export function progressOfQuestion(
  question: AiGradingQuestionRow,
  streams: ReadonlyMap<string, AiGradingStreamProgress>
): AiQuestionProgress | null {
  if (!["queued", "judging", "rejudging"].includes(question.status)) {
    return null
  }
  const rejudging = question.status === "rejudging"
  const requests = question.requests.filter(
    (request) => request.kind === (rejudging ? "rejudge" : "judge")
  )
  const activeRequests = requests.filter((request) =>
    ACTIVE_REQUEST_STATUSES.has(request.status)
  )
  const counted = rejudging ? activeRequests : requests
  const answerCount = counted.reduce(
    (acc, request) => acc + request.answers.length,
    0
  )
  const current =
    activeRequests.find((request) => request.status === "in_progress") ??
    activeRequests[0]
  const base = {
    rejudging,
    requestCount: rejudging ? 1 : Math.max(requests.length, 1),
    requestOrder: rejudging
      ? 1
      : Math.min(
          requests.filter(
            (request) => !ACTIVE_REQUEST_STATUSES.has(request.status)
          ).length + 1,
          Math.max(requests.length, 1)
        ),
    answerCount,
  }
  if (!current) {
    return {
      ...base,
      stage: "building",
      judged: null,
      startedAt: new Date(question.updatedAt),
    }
  }
  const startedAt = new Date(current.updatedAt)
  if (current.status === "queued") {
    return { ...base, stage: "waiting", judged: null, startedAt }
  }
  if (current.externalBatchId) {
    return { ...base, stage: "batch", judged: null, startedAt }
  }
  const stream = streams.get(current.id)
  if (stream?.phase === "writing") {
    return {
      ...base,
      stage: "writing",
      judged: {
        count: Math.min(stream.judgedCount, current.answers.length),
        total: current.answers.length,
      },
      startedAt,
    }
  }
  return { ...base, stage: "thinking", judged: null, startedAt }
}

/** 進み具合の段階の言い方 */
export function progressStageLabel(progress: AiQuestionProgress): string {
  switch (progress.stage) {
    case "building":
      return progress.rejudging
        ? "判断し直す答案を準備しています"
        : "答案の一覧画像を作っています"
    case "waiting":
      return "送信の順番を待っています"
    case "thinking":
      return progress.rejudging
        ? "AI が判断し直しています"
        : "AI が考えています"
    case "writing":
      return progress.judged
        ? `判定を書いています ${progress.judged.count}／${progress.judged.total}件`
        : "判定を書いています"
    case "batch":
      return "バッチの結果を待っています（最大1日）"
  }
}

/** 経過時間の言い方（m:ss） */
export function elapsedLabel(startedAt: Date, now: number): string {
  const seconds = Math.max(0, Math.floor((now - startedAt.getTime()) / 1000))
  const minutes = Math.floor(seconds / 60)
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`
}

/** 確認への先生の答え（選んだ選択肢か「その他」の文。答えていなければ null） */
export function answerOfConfirmation(
  confirmation: AiGradingConfirmationRow
):
  | { kind: "option"; optionId: string; text: string }
  | { kind: "other"; text: string }
  | null {
  if (confirmation.answeredAt === null) return null
  const chosen = confirmation.options.find((option) => option.chosen)
  if (chosen) return { kind: "option", optionId: chosen.id, text: chosen.label }
  return confirmation.otherText === ""
    ? null
    : { kind: "other", text: confirmation.otherText }
}

/**
 * 確認の「その他」で判断し直した結果。確認に出した答案だけを送った、最後の判断し直しの依頼を読む
 * （依頼の行は確認を指さないので、送った答案が確認の答案に含まれるもので見分ける）
 */
export function rejudgeOutcomeOf(
  question: AiGradingQuestionRow,
  confirmation: AiGradingConfirmationRow,
  scaleLevels: readonly { id: string; label: string }[]
):
  | { kind: "running" }
  | { kind: "failed"; errorMessage: string }
  | { kind: "ended"; summary: string }
  | null {
  const memberIds = new Set(
    confirmation.members.map((member) => member.examStudentId)
  )
  const request = question.requests
    .filter(
      (candidate) =>
        candidate.kind === "rejudge" &&
        candidate.answers.length > 0 &&
        candidate.answers.every((answer) => memberIds.has(answer.examStudentId))
    )
    .at(-1)
  if (!request) return null
  if (ACTIVE_REQUEST_STATUSES.has(request.status)) return { kind: "running" }
  if (request.status !== "ended") {
    return { kind: "failed", errorMessage: request.errorMessage }
  }
  const counts = new Map<string, number>()
  question.judgments
    .filter((judgment) => judgment.requestId === request.id)
    .forEach((judgment) => {
      const label = verdictLabel(
        {
          status: toScoringStatus(judgment.status),
          partialScore: judgment.partialScore,
          scaleLevelId: judgment.scaleLevelId,
        },
        scaleLevels
      )
      counts.set(label, (counts.get(label) ?? 0) + 1)
    })
  return {
    kind: "ended",
    summary: [...counts]
      .map(([label, count]) => `${label} ${count}件`)
      .join("・"),
  }
}

/**
 * 判断を終えた設問の概要（確認のやり取りの頭に、AI の吹き出しとして出す）。
 * 効いている AI提案（確認で決めた扱いを含む）を判定ごとに数える
 */
export function summaryOfQuestion(question: AiGradingQuestionRow): {
  judgedCount: number
  verdictCounts: string
  confirmationCount: number
} | null {
  if (question.status !== "judged") return null
  const scaleLevels = question.cropRegion.scoreScale?.levels ?? []
  const counts = new Map<string, number>()
  const proposals = [...proposalsOfQuestion(question).values()]
  proposals.forEach((proposal) => {
    const label = verdictLabel(proposal, scaleLevels)
    counts.set(label, (counts.get(label) ?? 0) + 1)
  })
  return {
    judgedCount: proposals.length,
    verdictCounts: [...counts]
      .map(([label, count]) => `${label} ${count}件`)
      .join("・"),
    confirmationCount: question.confirmations.length,
  }
}

/** 費用を数える送り先（回の事業者・モデル・送り方） */
export interface AiCostTarget {
  provider: string
  model: string
  mode: string
}

/** 設問の依頼を、費用をまとめる形にする（依頼ごとのトークン数に、回の送り先を添える） */
export function costedRequestsOf(
  question: AiGradingQuestionRow,
  target: AiCostTarget
) {
  return question.requests.map((request) => ({
    provider: target.provider,
    model: target.model,
    mode: target.mode,
    inputTokens: request.inputTokens,
    outputTokens: request.outputTokens,
    cacheReadTokens: request.cacheReadTokens,
    cacheWriteTokens: request.cacheWriteTokens,
  }))
}
