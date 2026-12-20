"use client"

import { ImageIcon, Send } from "lucide-react"
import { Focusable } from "react-aria-components"

import { HoverCard, HoverCardTrigger } from "@/components/ui/hover-card"
import type { AiPricing } from "@/electron-src/lib/aiGrading/providerCredentialStore"
import { formatUsd, summarizeRunCosts } from "@/lib/aiUsageCost"
import { toAiGradingAsk } from "@/lib/shared/aiGrading/questionGrading"
import type { AiGradingSessionRow } from "@/queries/aiGrading"

import { formatChatTime, sentSteps } from "./utils/aiConversation"
import type { AiGradingQuestionRow } from "./utils/aiProposals"

interface AiSentStepsProps {
  session: AiGradingSessionRow
  question: AiGradingQuestionRow
  request: AiGradingQuestionRow["requests"][number]
  hasModelAnswerImage: boolean
  pricing: AiPricing | undefined
  now: Date
}

/**
 * アプリが AI に送ったこと（依頼1回分）。AI の発言ではないので吹き出しにせず、左寄せで段ごとに1行ずつ出す。
 * 右に時刻と、AI に送った段にはその依頼の料金の概算。ホバーで、何をどう送ったかの詳細を出す
 */
export function AiSentSteps({
  session,
  question,
  request,
  hasModelAnswerImage,
  pricing,
  now,
}: AiSentStepsProps) {
  const isEnded = request.status === "ended"
  const steps = sentSteps({
    isFirstTurn: request.kind === "judge",
    ask: toAiGradingAsk(request.ask),
    answerCount: request.answers.length,
    sheetCount: request.sheetCount,
    hasModelAnswerImage,
    materialCount: session.materials.length,
    hasPolicy: session.policyText.trim() !== "",
    hasNotes: session.notes.trim() !== "",
    isBatch: request.externalBatchId !== null,
    model: session.model,
    usage: isEnded ? request : null,
  })
  const cost =
    pricing && isEnded
      ? summarizeRunCosts(
          [
            {
              provider: session.provider,
              model: session.model,
              mode: session.mode,
              inputTokens: request.inputTokens,
              outputTokens: request.outputTokens,
              cacheReadTokens: request.cacheReadTokens,
              cacheWriteTokens: request.cacheWriteTokens,
            },
          ],
          pricing
        )
      : null
  const time = formatChatTime(request.createdAt, now)

  return (
    <ul
      className="space-y-0.5"
      aria-label={`${question.cropRegion.label} の送信`}
    >
      {steps.map((step) => (
        <li key={step.key}>
          <HoverCardTrigger delay={200}>
            <Focusable>
              <div
                className="flex cursor-default items-center gap-2 rounded px-1 py-0.5 text-xs text-muted-foreground hover:bg-muted/60"
                tabIndex={0}
                data-testid="ai-sent-step"
              >
                {step.showsCost ? (
                  <Send className="size-3.5 shrink-0" aria-hidden />
                ) : (
                  <ImageIcon className="size-3.5 shrink-0" aria-hidden />
                )}
                <span className="min-w-0 flex-1 truncate">
                  {question.cropRegion.label}：{step.text}
                </span>
                <span className="shrink-0 tabular-nums">
                  {step.showsCost && cost
                    ? `${formatUsd(cost.pricedUsd)}${cost.unpriced.length > 0 ? "＋" : ""}・`
                    : ""}
                  {time}
                </span>
              </div>
            </Focusable>
            <HoverCard
              placement="bottom start"
              className="w-96 space-y-1 text-xs"
            >
              {step.details.map((detail) => (
                <p key={detail}>{detail}</p>
              ))}
            </HoverCard>
          </HoverCardTrigger>
        </li>
      ))}
    </ul>
  )
}
