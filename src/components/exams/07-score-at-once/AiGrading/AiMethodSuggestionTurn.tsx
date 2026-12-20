"use client"

import { useMutation } from "@tanstack/react-query"

import { dismissAiGradingMethodSuggestionMutation } from "@/queries/aiGrading"
import { isScoringMethod } from "@/types/rubric.types"

import { SCORING_METHOD_LABELS } from "../Rubric/utils/rubricEffectLabel"
import { AiAssistantMessage, AiUserMessage } from "./AiChatMessages"
import { AiChatSuggestion, AiChatSuggestions } from "./AiChatSuggestions"
import type { AiGradingQuestionRow } from "./utils/aiProposals"

interface AiMethodSuggestionTurnProps {
  examId: string
  question: AiGradingQuestionRow
  /** 「方式を変える」で、モーダルを閉じて採点パネルで変えてもらう */
  onChangeMethod: () => void
}

/**
 * 採点方式が合っているかの問い（AI が方式の変更を提案したときだけ）。チャットの AI の発言として出し、
 * 返信の候補は「今の方式のままにする」（提案を閉じる）と「方式を変える」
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
  return (
    <>
      <AiAssistantMessage>
        <p className="font-medium">
          {question.cropRegion.label}
          ：この設問は{SCORING_METHOD_LABELS[suggested]}
          のほうが判断しやすいかもしれません
        </p>
        <p>{question.suggestionReason}</p>
      </AiAssistantMessage>
      {question.suggestionDismissedAt !== null ? (
        <AiUserMessage>今の方式のままにする</AiUserMessage>
      ) : (
        <AiChatSuggestions aria-label="採点方式への返信の候補">
          <AiChatSuggestion
            isDisabled={dismiss.isPending}
            onPress={() => dismiss.mutate(question.id)}
          >
            今の方式のままにする
          </AiChatSuggestion>
          <AiChatSuggestion onPress={onChangeMethod}>
            方式を変える
          </AiChatSuggestion>
        </AiChatSuggestions>
      )}
    </>
  )
}
