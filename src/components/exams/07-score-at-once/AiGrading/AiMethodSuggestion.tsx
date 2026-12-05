"use client"

import { useMutation } from "@tanstack/react-query"
import { Lightbulb } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { dismissAiGradingMethodSuggestionMutation } from "@/queries/aiGrading"
import { isScoringMethod } from "@/types/rubric.types"

import { SCORING_METHOD_LABELS } from "../Rubric/utils/rubricEffectLabel"
import type { AiGradingQuestionRow } from "./utils/aiProposals"

interface AiMethodSuggestionProps {
  examId: string
  question: AiGradingQuestionRow
}

/**
 * AI からの採点方式の変更の提案（必要なときだけ AI が出す。設定で断れる）。
 * 普段は小さな札だけを出し、押すと理由と「閉じる」を出す。方式を変えるのは先生
 * （右の採点パネルの「採点方式」。類型方式は 03 の領域設定）。設問の方式が提案と同じになったら出さない
 */
export function AiMethodSuggestion({
  examId,
  question,
}: AiMethodSuggestionProps) {
  const dismiss = useMutation(dismissAiGradingMethodSuggestionMutation(examId))
  const suggested = question.suggestedScoringMethod
  if (
    !isScoringMethod(suggested) ||
    question.suggestionDismissedAt !== null ||
    suggested === question.cropRegion.scoringMethod
  ) {
    return null
  }
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          size="sm"
          variant="outline"
          className="gap-1 border-amber-300 text-amber-800"
          aria-label={`AI が${SCORING_METHOD_LABELS[suggested]}への変更を提案しています`}
        >
          <Lightbulb className="size-4" />
          {SCORING_METHOD_LABELS[suggested]}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 space-y-3 text-sm">
        <p>{question.suggestionReason}</p>
        <div className="flex justify-end">
          <Button
            size="sm"
            variant="ghost"
            disabled={dismiss.isPending}
            onClick={() => dismiss.mutate(question.id)}
          >
            閉じる
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
