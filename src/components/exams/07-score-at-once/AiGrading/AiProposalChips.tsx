"use client"

import { PROPOSAL_FILL_LEGEND } from "@/components/exams/07-score-at-once/ScoringGrid/constants/proposalFill"
import { getDynamicScoreStatusConfig } from "@/components/exams/07-score-at-once/ScoringGrid/constants/scoreStatusConfig"
import { useScoringStatusColors } from "@/hooks/07-score-at-once/useScoringStatusColors"
import { SCORING_STATUS_LABELS } from "@/lib/shared/scoringStatusLabels"

import {
  type ScaleLevelChoice,
  scaleLevelColorsAt,
} from "../ScaleLevel/utils/scaleLevelAppearance"
import { confidenceLabel, describeJudgement } from "./utils/answerDisplay"
import type { ReviewedAiGradingAnswer } from "./utils/answerReview"
import {
  classifyProposalChip,
  hasJudgement,
  PROPOSAL_CHIP_LABELS,
  type ProposalChipKind,
} from "./utils/proposalChip"
import type { QuestioningScore } from "./utils/questioningSteps"
import {
  REVIEW_REASON_LABELS,
  type ReviewReason,
  reviewReasonsFrom,
} from "./utils/reviewReasons"
import { scoreOfJudgement } from "./utils/scoreComparison"

interface AiProposalChipsProps {
  reviewedAnswer: ReviewedAiGradingAnswer
  points: number | null
  /** 設問の類型表の類型（並び順のまま。類型方式でなければ空） */
  scaleLevels: readonly ScaleLevelChoice[]
  /**
   * 問いかけで確定すると付く予定の点（このマスの下書き）。類型なら記号の札、部分点・保留なら点の札を添える
   * （斜線は採点の状態の色なので、どの類型か・何点かは札で示す）。無ければ null
   */
  draftScore: QuestioningScore | null
}

/** 類型の並び順と記号（類型表に無い類型は null） */
function scaleLevelAt(
  scaleLevels: readonly ScaleLevelChoice[],
  scaleLevelId: string | null
): { order: number; scaleLevel: ScaleLevelChoice } | null {
  const order = scaleLevels.findIndex(
    (scaleLevel) => scaleLevel.id === scaleLevelId
  )
  return order < 0 ? null : { order, scaleLevel: scaleLevels[order] }
}

/** 札そのものが示すので、印としては出さない理由 */
const REASONS_SHOWN_IN_CHIP: ReadonlySet<ReviewReason> = new Set([
  "awaitingResult",
  "errored",
  "refused",
  "lowConfidence",
  "mediumConfidence",
])

/**
 * 札の枠。判定のある札は状態の色の破線の枠（style で付ける）。AI の判定は提案で、
 * 点は問いかけの確定で入る。判定の無い札は灰色の破線で、色を持たない
 */
const CHIP_FRAME_CLASS: Record<ProposalChipKind, string> = {
  none: "border-dashed border-gray-300 bg-transparent text-gray-400",
  awaiting: "border-dashed border-gray-300 bg-transparent text-gray-500",
  failed: "border-dashed border-gray-300 bg-transparent text-gray-500",
  refused: "border-dashed border-gray-300 bg-transparent text-gray-500",
  proposal: "border-dashed bg-white",
}

/** 確信度が高くないときに添える1文字 */
const CONFIDENCE_MARK: Record<string, string> = { medium: "中", low: "低" }

/**
 * 一覧の答案の下に出す、AI の提案の札（簡素に1行）。
 *
 * - 判定があれば「AI＋状態のアイコン＋点」だけ。未確定か確定かはマスの斜線・塗りが示す。
 *   類型方式の設問で AI が類型を付けたなら「AI＋類型の記号」を類型の色で出す
 * - 問いかけで類型を付ける予定のマスには「→ A」を類型の色で添える
 * - 確信度が中・低なら「中」「低」を添える
 * - 要確認の理由（AI 由来）と、アプリが画像から測った印は、小さな「!」1つにまとめ、
 *   中身はツールチップで AI 由来と画像由来に分けて示す（同じ並びに混ぜない）
 */
export function AiProposalChips({
  reviewedAnswer,
  points,
  scaleLevels,
  draftScore,
}: AiProposalChipsProps) {
  const statusConfig = getDynamicScoreStatusConfig(useScoringStatusColors())
  const { review } = reviewedAnswer
  const kind = classifyProposalChip(reviewedAnswer)
  const attempt = review.displayedAttempt?.attempt ?? null
  const judgement =
    attempt && hasJudgement(kind)
      ? {
          status: attempt.status,
          partialScore: attempt.partialScore,
          scaleLevelId: attempt.scaleLevelId,
        }
      : null
  const aiScaleLevel =
    judgement?.status === "evaluated"
      ? scaleLevelAt(scaleLevels, judgement.scaleLevelId)
      : null
  const aiScaleColors = aiScaleLevel
    ? scaleLevelColorsAt(aiScaleLevel.order)
    : null
  const draftScaleLevel =
    draftScore?.status === "evaluated"
      ? scaleLevelAt(scaleLevels, draftScore.scaleLevelId)
      : null
  const draftScaleColors = draftScaleLevel
    ? scaleLevelColorsAt(draftScaleLevel.order)
    : null
  /** 下書きの部分点・保留の点（点の無い下書きは null） */
  const draftPoints =
    draftScore &&
    (draftScore.status === "partial" || draftScore.status === "pending") &&
    draftScore.partialScore !== null
      ? {
          status: draftScore.status,
          partialScore: draftScore.partialScore,
          config: statusConfig[draftScore.status],
        }
      : null
  const config = judgement ? statusConfig[judgement.status] : null
  const Icon = config?.icon
  const score = judgement ? scoreOfJudgement(judgement, points) : null
  const confidenceMark = judgement
    ? CONFIDENCE_MARK[attempt?.confidence ?? ""]
    : undefined

  const aiNotes = [
    ...reviewReasonsFrom(review.reviewReasons, "ai"),
    ...reviewReasonsFrom(review.reviewReasons, "comparison"),
  ]
    .filter((reviewReason) => !REASONS_SHOWN_IN_CHIP.has(reviewReason))
    .map((reviewReason) => REVIEW_REASON_LABELS[reviewReason])
    .concat(review.isFromOtherPrompt ? ["別の採点指示の判定"] : [])
  const noteLines = [
    ...(aiNotes.length > 0 ? [`AI: ${aiNotes.join("・")}`] : []),
  ]

  const chipTitle = judgement
    ? `AI: ${describeJudgement(judgement.status, judgement.partialScore, aiScaleLevel?.scaleLevel.label ?? null)}（確信度 ${confidenceLabel(attempt?.confidence ?? "")}）・${PROPOSAL_CHIP_LABELS[kind]}\n${PROPOSAL_FILL_LEGEND}`
    : PROPOSAL_CHIP_LABELS[kind]

  return (
    <div
      className="flex items-center gap-1 text-[10px] leading-4"
      data-testid="ai-proposal-chips"
    >
      <span
        data-testid="ai-proposal-chip"
        data-kind={kind}
        title={chipTitle}
        className={`inline-flex items-center gap-0.5 rounded border px-1 ${CHIP_FRAME_CLASS[kind]}`}
        style={
          aiScaleColors
            ? { borderColor: aiScaleColors.text }
            : config
              ? { borderColor: config.iconStyle.color }
              : undefined
        }
      >
        {aiScaleLevel && aiScaleColors ? (
          <>
            <span className="text-gray-500">AI</span>
            <span
              className="rounded-sm px-0.5 font-bold"
              style={{
                backgroundColor: aiScaleColors.bg,
                color: aiScaleColors.text,
              }}
            >
              {aiScaleLevel.scaleLevel.label}
            </span>
            {confidenceMark && (
              <span className="font-medium text-amber-700">
                {confidenceMark}
              </span>
            )}
          </>
        ) : Icon && config && judgement ? (
          <>
            <span className="text-gray-500">AI</span>
            <Icon className="h-3 w-3 shrink-0" style={config.iconStyle} />
            <span className="font-medium" style={config.textStyle}>
              {score === null
                ? SCORING_STATUS_LABELS[judgement.status]
                : `${score}点`}
            </span>
            {confidenceMark && (
              <span className="font-medium text-amber-700">
                {confidenceMark}
              </span>
            )}
          </>
        ) : (
          PROPOSAL_CHIP_LABELS[kind]
        )}
      </span>
      {draftScaleLevel && draftScaleColors && (
        <span
          data-testid="ai-draft-scale-level"
          title={`反映すると類型 ${draftScaleLevel.scaleLevel.label}`}
          className="rounded-sm border px-1 font-bold"
          style={{
            backgroundColor: draftScaleColors.bg,
            color: draftScaleColors.text,
            borderColor: draftScaleColors.text,
          }}
        >
          → {draftScaleLevel.scaleLevel.label}
        </span>
      )}
      {draftPoints && (
        <span
          data-testid="ai-draft-points"
          title={`反映すると${SCORING_STATUS_LABELS[draftPoints.status]} ${draftPoints.partialScore}点`}
          className="rounded-sm border px-1 font-bold"
          style={{
            ...draftPoints.config.textStyle,
            borderColor: draftPoints.config.iconStyle.color,
          }}
        >
          → {draftPoints.partialScore}点
        </span>
      )}
      {noteLines.length > 0 && (
        <span
          data-testid="ai-proposal-notes"
          title={noteLines.join("\n")}
          aria-label={noteLines.join("。")}
          className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-amber-400 font-bold text-amber-700"
        >
          !
        </span>
      )}
    </div>
  )
}
