"use client"

import { useMutation } from "@tanstack/react-query"

import { Button } from "@/components/ui/button"
import { dismissAiGradingMethodSuggestionMutation } from "@/queries/aiGrading"
import { isScoringMethod } from "@/types/rubric.types"

import { SCORING_METHOD_LABELS } from "../Rubric/utils/rubricEffectLabel"
import type { AiGradingQuestionRow } from "./utils/aiProposals"

interface AiMethodSuggestionTurnProps {
  examId: string
  question: AiGradingQuestionRow
  /** 「方式を変える」で、モーダルを閉じて採点パネルで変えてもらう */
  onChangeMethod: () => void
}

/**
 * 採点方式が合っているかの問い（AI が方式の変更を提案したときだけ）。判定の概要のすぐ後に、
 * AI の問いとして出す。先生の答えは「今の方式のままにする」（提案を閉じる）か「方式を変える」
 * （モーダルを閉じ、右の採点パネルの「採点方式」で変えてから、もう一度 AI採点する）
 */
export function AiMethodSuggestionTurn({
  examId,
  question,
  onChangeMethod,
}: AiMethodSuggestionTurnProps) {
  const dismiss = useMutation(dismissAiGradingMethodSuggestionMutation(examId))
  const suggested = question.suggestedScoringMethod
  if (
    !isScoringMethod(suggested) ||
    suggested === question.cropRegion.scoringMethod
  ) {
    return null
  }
  const isDismissed = question.suggestionDismissedAt !== null
  return (
    <div className="space-y-2">
      <div className="w-fit max-w-[85%] space-y-1 rounded-2xl bg-muted px-3 py-2 text-sm">
        <p className="font-medium">
          この設問は{SCORING_METHOD_LABELS[suggested]}
          のほうが判断しやすいかもしれません
        </p>
        <p>{question.suggestionReason}</p>
      </div>
      {isDismissed ? (
        <p className="ml-auto w-fit max-w-[85%] rounded-2xl bg-primary px-3 py-2 text-sm text-primary-foreground">
          今の方式のままにする
        </p>
      ) : (
        <div className="ml-auto flex w-fit gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={dismiss.isPending}
            onClick={() => dismiss.mutate(question.id)}
          >
            今の方式のままにする
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onChangeMethod}
          >
            方式を変える
          </Button>
        </div>
      )}
    </div>
  )
}
