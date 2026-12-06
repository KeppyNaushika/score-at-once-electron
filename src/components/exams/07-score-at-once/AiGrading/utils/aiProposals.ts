/**
 * AI採点の回の行から、設問ごとの状態と、答案ごとに効く AI提案を読む（docs/vlm-grading-design.md）。
 *
 * - 答案の判定は、新しい依頼のものが効く（確認の「その他」で判断し直した判定は後から書かれる）
 * - 確認に選択肢で答えたら、確認に出した答案はその選択肢の判定になる（判定より優先する）
 * - 確認のある設問は、確認に全部答えて「AI提案を画面で見る」で完了するまで確認待ち（答えを変えると戻る）
 *
 * main は行をそのまま返し、ここで読む（計算は renderer 側）。
 */

import { SCORING_STATUS_LABELS } from "@/lib/shared/scoringStatusLabels"
import type { AiGradingSessionRow } from "@/queries/aiGrading"
import {
  type AiGradingQuestionStatus,
  toAiGradingQuestionStatus,
} from "@/types/aiGrading.types"
import {
  type ScoringStatus,
  toScoringStatus,
} from "@/types/scoringStatus.types"

export type AiGradingQuestionRow = AiGradingSessionRow["questions"][number]
export type AiGradingConfirmationRow =
  AiGradingQuestionRow["confirmations"][number]

/** 答案1件に効く AI提案 */
export interface AiProposal {
  examStudentId: string
  status: ScoringStatus
  partialScore: number | null
  scaleLevelId: string | null
  reading: string
  reason: string
  /** 確認で先生が選んだ扱いで決まったか */
  decidedByConfirmation: boolean
  /** 後から直せる論点をおすすめで仮に決めた判定か */
  provisional: boolean
}

/** 設問の、画面に出す状態 */
export type AiQuestionPhase =
  | { kind: "running"; status: AiGradingQuestionStatus }
  | { kind: "failed"; errorMessage: string }
  /** 確認待ち。unansweredCount が 0 なら、答え終えて完了を待っている */
  | { kind: "confirming"; unansweredCount: number }
  | { kind: "proposed" }
  | { kind: "adopted" }

/** 確認に答えたか */
export const isConfirmationAnswered = (
  confirmation: AiGradingConfirmationRow
): boolean => confirmation.answeredAt !== null

/** 設問の状態を読む */
export function phaseOfQuestion(
  question: AiGradingQuestionRow
): AiQuestionPhase {
  const status = toAiGradingQuestionStatus(question.status)
  if (status === "failed") {
    return { kind: "failed", errorMessage: question.errorMessage }
  }
  if (status !== "judged") return { kind: "running", status }
  const unansweredCount = question.confirmations.filter(
    (confirmation) => !isConfirmationAnswered(confirmation)
  ).length
  if (
    unansweredCount > 0 ||
    (question.confirmations.length > 0 && question.proposalCompletedAt === null)
  ) {
    return { kind: "confirming", unansweredCount }
  }
  return question.adoptedAt ? { kind: "adopted" } : { kind: "proposed" }
}

/** 設問の状態の短い言い方 */
export function phaseLabel(phase: AiQuestionPhase): string {
  switch (phase.kind) {
    case "running":
      return phase.status === "rejudging"
        ? "AI が考え中"
        : phase.status === "queued"
          ? "準備中"
          : "AI が判断中"
    case "failed":
      return "失敗"
    case "confirming":
      return phase.unansweredCount > 0
        ? `確認待ち ${phase.unansweredCount}件`
        : "確認の完了待ち"
    case "proposed":
      return "AI提案あり"
    case "adopted":
      return "反映済み"
  }
}

/** 答案ごとに効く AI提案（受験者 id → 提案） */
export function proposalsOfQuestion(
  question: AiGradingQuestionRow
): Map<string, AiProposal> {
  const requestOrder = new Map(
    question.requests.map((request, index) => [request.id, index])
  )
  const proposals = new Map<string, AiProposal>()
  const latestOrder = new Map<string, number>()
  question.judgments.forEach((judgment) => {
    const order = requestOrder.get(judgment.requestId) ?? -1
    if ((latestOrder.get(judgment.examStudentId) ?? -2) > order) return
    latestOrder.set(judgment.examStudentId, order)
    proposals.set(judgment.examStudentId, {
      examStudentId: judgment.examStudentId,
      status: toScoringStatus(judgment.status),
      partialScore: judgment.partialScore,
      scaleLevelId: judgment.scaleLevelId,
      reading: judgment.reading,
      reason: judgment.reason,
      decidedByConfirmation: false,
      provisional: judgment.provisional,
    })
  })
  question.confirmations.forEach((confirmation) => {
    const chosen = confirmation.options.find((option) => option.chosen)
    if (!chosen) return
    confirmation.members.forEach((member) => {
      const proposal = proposals.get(member.examStudentId)
      proposals.set(member.examStudentId, {
        examStudentId: member.examStudentId,
        status: toScoringStatus(chosen.setStatus),
        partialScore: chosen.setScore,
        scaleLevelId: chosen.setScaleLevelId,
        reading: proposal?.reading ?? "",
        reason: chosen.description || chosen.label,
        decidedByConfirmation: true,
        provisional: false,
      })
    })
  })
  return proposals
}

/** 判定の言い方（「正答」「部分点 1点」「類型 A」など） */
export function verdictLabel(
  verdict: Pick<AiProposal, "status" | "partialScore" | "scaleLevelId">,
  scaleLevels: readonly { id: string; label: string }[]
): string {
  if (verdict.status === "evaluated") {
    const label =
      scaleLevels.find((scaleLevel) => scaleLevel.id === verdict.scaleLevelId)
        ?.label ?? ""
    return `類型 ${label === "" ? "（記号なし）" : label}`
  }
  const statusLabel = SCORING_STATUS_LABELS[verdict.status]
  return verdict.partialScore === null
    ? statusLabel
    : `${statusLabel} ${verdict.partialScore}点`
}
