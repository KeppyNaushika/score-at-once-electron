/**
 * AI採点の問いかけ（docs/vlm-grading-design.md §3-5）の問いを、届いた行から組み立てる。
 *
 * 類型方式の設問（§4-8-6）では、判定を決める案の選択肢が類型（「A にする」）・無答・保留になる。
 *
 * 並び: 採点方式（直接採点の設問に点を加減する案があるときだけ）→ 2段目の項目の案（既存の項目に
 * 当たる案 → 判定を決める案 → 点を加減する案）→ どの案にも入らない答案。
 * 答えは AI の層の答えの行（案への答え・答案ごとの答え・実行の採点方式の下書き）から導く。
 */

import { effectiveProposalAdviceDraftText } from "@/lib/shared/aiGrading/proposalAdviceDraft"
import type { ScoringMethod } from "@/types/rubric.types"
import { toScoringStatus } from "@/types/scoringStatus.types"

import {
  rubricEffectLabel,
  SCORING_METHOD_LABELS,
} from "../../Rubric/utils/rubricEffectLabel"
import type { AiGradingRunRow } from "../types"
import {
  decisionFromAttemptResponses,
  KEEP_OPTION_KEY,
  latestAttemptResponse,
} from "./attemptResponseDecision"
import { recommendedScoringMethodOf } from "./questioningFlow"
import {
  describeScore,
  type QuestioningAdvice,
  type QuestioningDecision,
  type QuestioningMember,
  type QuestioningScaleLevel,
  type QuestioningScore,
  type QuestioningStep,
  type QuestioningStepState,
} from "./questioningSteps"
import {
  type AiRubricProposalRow,
  attemptsOutsideProposals,
  latestProposalResponse,
  optionEffectOf,
  orderMembersByConfidence,
  orderProposalsForQuestioning,
  proposalAnswerKindOf,
} from "./rubricProposals"

/** 採点方式の問いの id（行の id ではない） */
export const SCORING_METHOD_STEP_ID = "scoringMethod"
/** どの案にも入らない答案の問いの id */
const OUTSIDE_STEP_ID = "outside"

/** 採点方式の問いの選択肢（この順） */
const QUESTIONING_SCORING_METHODS = ["deduction", "addition"] as const
export type QuestioningScoringMethod =
  (typeof QUESTIONING_SCORING_METHODS)[number]

/**
 * 採点方式の問いの「正誤方式のまま」の選択肢。下書きにはせず、点を加減する選択肢を作らせずに
 * 2段目を作り直す（§3-5）。作り直した案には点を加減する選択肢が無いので、採点方式の問いは出ない
 */
export const KEEP_POINTS_OPTION_KEY = "points"

export const isQuestioningScoringMethod = (
  candidate: string
): candidate is QuestioningScoringMethod =>
  QUESTIONING_SCORING_METHODS.some((method) => method === candidate)

/** 答案を受験者ごとに1回ずつ、確信度の低い順に */
function membersOf(
  attempts: readonly {
    id: string
    examStudentId: string
    confidence: string
  }[]
): QuestioningMember[] {
  const seen = new Set<string>()
  return orderMembersByConfidence(attempts.map((attempt) => ({ attempt })))
    .filter(({ attempt }) => {
      if (seen.has(attempt.examStudentId)) return false
      seen.add(attempt.examStudentId)
      return true
    })
    .map(({ attempt }) => ({
      examStudentId: attempt.examStudentId,
      attemptId: attempt.id,
    }))
}

/** 案に点を加減する選択肢があるか（直接採点のままでは計算できない） */
const hasAdjustOption = (proposal: Pick<AiRubricProposalRow, "options">) =>
  proposal.options.some((option) => option.effectKind === "adjust")

/**
 * 案の助言。直していないときの文は、当たる項目（既存の項目に当たる案はその項目、前に確定して
 * できた・結び付けた項目があればそれ）の今の助言、どちらも無ければ AI の文案。
 * 助言の欄で直していれば（最後の確定より後に直した文。`effectiveProposalAdviceDraftText`）その文が効く
 */
export function proposalAdviceOf(
  proposal: Pick<
    AiRubricProposalRow,
    "adviceDraft" | "matchedRubricItem" | "responses" | "adviceDrafts"
  >
): QuestioningAdvice {
  const committedItem = proposal.responses.findLast(
    (response) =>
      response.committedAt !== null && response.resultRubricItem !== null
  )?.resultRubricItem
  const rubricItem = proposal.matchedRubricItem ?? committedItem ?? null
  const baseText = rubricItem?.adviceText ?? proposal.adviceDraft
  const editedText = effectiveProposalAdviceDraftText(
    proposal.adviceDrafts,
    proposal.responses
  )
  return {
    baseText,
    rubricItemId: rubricItem?.id ?? null,
    text: editedText ?? baseText,
  }
}

/**
 * 「その他」の欄に書いてある文。同じ案・同じ教員の行が複数あれば（一意制約を置かないので、端末をまたぐと
 * 起こりうる）updatedAt の新しい方（同じ時刻なら id の大きい方）。行が無ければ null
 */
function latestInstructionDraftText(
  instructionDrafts: readonly Pick<
    AiRubricProposalRow["instructionDrafts"][number],
    "id" | "instructionText" | "updatedAt"
  >[]
): string | null {
  const latestDraft = instructionDrafts.reduce<
    (typeof instructionDrafts)[number] | null
  >((latest, instructionDraft) => {
    if (!latest) return instructionDraft
    const timeDifference =
      new Date(instructionDraft.updatedAt).getTime() -
      new Date(latest.updatedAt).getTime()
    return timeDifference > 0 ||
      (timeDifference === 0 && instructionDraft.id.localeCompare(latest.id) > 0)
      ? instructionDraft
      : latest
  }, null)
  return latestDraft?.instructionText ?? null
}

/**
 * 選択肢の言葉。判定を決める選択肢は付く点（「誤答 0点」）、類型にする選択肢は「A にする」、
 * 点を加減する選択肢は加減（「−1点」）
 */
function optionLabelOf(
  option: AiRubricProposalRow["options"][number],
  score: QuestioningScore | null,
  points: number | null,
  scaleLevels: readonly QuestioningScaleLevel[]
): string {
  if (!score) return rubricEffectLabel(optionEffectOf(option), scaleLevels)
  const scoreLabel = describeScore(score, points, scaleLevels)
  return score.status === "evaluated" ? `${scoreLabel} にする` : scoreLabel
}

/** 案1つの問い */
function proposalStepOf(
  proposal: AiRubricProposalRow,
  points: number | null,
  scaleLevels: readonly QuestioningScaleLevel[]
): QuestioningStep {
  const members = membersOf(proposal.members.map((member) => member.attempt))
  return {
    id: proposal.id,
    kind: "proposal",
    title: proposal.label,
    question: "この答案をどう採点しますか？",
    detail: proposal.description,
    advice: proposalAdviceOf(proposal),
    members,
    options: proposal.options.map((option) => {
      const setStatus =
        option.effectKind === "set" && option.setStatus !== null
          ? toScoringStatus(option.setStatus)
          : null
      const score = setStatus
        ? {
            status: setStatus,
            partialScore: option.setScore,
            scaleLevelId: option.setScaleLevelId,
          }
        : null
      return {
        key: option.id,
        label: optionLabelOf(option, score, points, scaleLevels),
        description: option.rationale,
        recommended: option.recommended,
        score,
        writesScore: true,
      }
    }),
    allowsManual: true,
    allowsInstruction: true,
    instructionDraft: latestInstructionDraftText(proposal.instructionDrafts),
  }
}

/** 案への最新の答え（下書きか確定済み）から、決めたことを読む */
function proposalDecisionOf(
  proposal: AiRubricProposalRow,
  step: Pick<QuestioningStep, "members">
): Omit<QuestioningStepState, "step"> {
  const latest = latestProposalResponse(proposal)
  if (!latest) {
    return {
      decision: null,
      isCommitted: false,
      draftProposalResponseId: null,
      draftAttemptResponseIds: [],
    }
  }
  const examStudentIdByAttemptId = new Map(
    step.members.map((member) => [member.attemptId, member.examStudentId])
  )
  /** 答えの行の点（受験者 → 付けた点。自分で採点の点） */
  const handScores = new Map(
    latest.scores.flatMap((score) => {
      const examStudentId = examStudentIdByAttemptId.get(score.attemptId)
      return examStudentId
        ? [
            [
              examStudentId,
              {
                status: toScoringStatus(score.status),
                partialScore: score.partialScore,
                scaleLevelId: score.scaleLevelId,
              },
            ] as const,
          ]
        : []
    })
  )
  const decision = ((): QuestioningDecision => {
    switch (proposalAnswerKindOf(latest)) {
      case "option":
        return { kind: "option", optionKey: latest.optionId ?? "" }
      case "instruction":
        return { kind: "instruction", text: latest.freeText }
      case "manual":
        return { kind: "manual", scores: handScores }
    }
  })()
  const isCommitted = latest.committedAt !== null
  return {
    decision,
    isCommitted,
    draftProposalResponseId: isCommitted ? null : latest.id,
    draftAttemptResponseIds: [],
  }
}

interface BuildGradingQuestioningInput {
  /** 問いかけに使う2段目の実行（無ければ問いは無い） */
  proposalRun: {
    questioningScoringMethod: string
    rubricProposals: AiRubricProposalRow[]
  } | null
  /** 2段目の元になった1段目の実行（どの案にも入らない答案を求める） */
  sourceGradeRun: Pick<AiGradingRunRow, "attempts"> | null
  scoringMethod: ScoringMethod
  points: number | null
  /** 設問の類型表の類型（並び順のまま。類型方式でなければ空）。類型の選択肢の言葉に使う */
  scaleLevels: readonly QuestioningScaleLevel[]
}

/** AI採点の問いを、問いかける順に、いまの答え付きで */
export function buildGradingQuestioning({
  proposalRun,
  sourceGradeRun,
  scoringMethod,
  points,
  scaleLevels,
}: BuildGradingQuestioningInput): QuestioningStepState[] {
  if (!proposalRun) return []
  const proposals = orderProposalsForQuestioning(proposalRun.rubricProposals)
  const states: QuestioningStepState[] = []

  // 類型方式の設問には点を加減する案が無く、採点方式も問わない（直接採点の設問だけ）
  if (scoringMethod === "points" && proposals.some(hasAdjustOption)) {
    const recommended = recommendedScoringMethodOf(proposals)
    const draftMethod = proposalRun.questioningScoringMethod
    states.push({
      step: {
        id: SCORING_METHOD_STEP_ID,
        kind: "scoringMethod",
        title: "採点方式",
        question: "点を加減する案があります。採点方式を選んでください。",
        detail: "",
        advice: null,
        members: [],
        options: [
          ...QUESTIONING_SCORING_METHODS.map((method) => ({
            key: method,
            label: SCORING_METHOD_LABELS[method],
            description:
              method === "deduction"
                ? "配点から、該当する項目の減点を引きます"
                : "0点から、該当する項目の加点を足します",
            recommended: method === recommended,
            score: null,
            writesScore: false,
          })),
          {
            key: KEEP_POINTS_OPTION_KEY,
            label: `${SCORING_METHOD_LABELS.points}のまま`,
            description:
              "点を加減しない案に作り直します（部分点は判定を決める選択肢で示します。画像は送りません）",
            recommended: false,
            score: null,
            writesScore: false,
          },
        ],
        allowsManual: false,
        allowsInstruction: false,
        instructionDraft: null,
      },
      decision: isQuestioningScoringMethod(draftMethod)
        ? { kind: "option", optionKey: draftMethod }
        : null,
      isCommitted: false,
      draftProposalResponseId: null,
      draftAttemptResponseIds: [],
    })
  }

  proposals.forEach((proposal) => {
    const step = proposalStepOf(proposal, points, scaleLevels)
    states.push({ step, ...proposalDecisionOf(proposal, step) })
  })

  const outsideAttempts = sourceGradeRun
    ? attemptsOutsideProposals(sourceGradeRun.attempts, proposals)
    : []
  if (outsideAttempts.length > 0) {
    const members = membersOf(outsideAttempts)
    const step: QuestioningStep = {
      id: OUTSIDE_STEP_ID,
      kind: "outside",
      title: "どの案にも入らない答案",
      question: "AI が、どの案にもどの採点項目にも振り分けなかった答案です。",
      detail: "",
      advice: null,
      members,
      options: [
        {
          key: KEEP_OPTION_KEY,
          label: "このままにする",
          description: "あとで採点する",
          recommended: true,
          score: null,
          writesScore: false,
        },
      ],
      allowsManual: true,
      allowsInstruction: false,
      instructionDraft: null,
    }
    const attemptById = new Map(
      outsideAttempts.map((attempt) => [attempt.id, attempt])
    )
    const read = decisionFromAttemptResponses(step, (attemptId) => {
      const attempt = attemptById.get(attemptId)
      return attempt ? latestAttemptResponse(attempt) : undefined
    })
    states.push({ step, ...read, draftProposalResponseId: null })
  }
  return states
}
