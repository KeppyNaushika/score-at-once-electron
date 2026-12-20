"use client"

import { useQuery } from "@tanstack/react-query"
import { Wallet } from "lucide-react"
import { useMemo } from "react"

import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover"
import { useAiGradingAvailability } from "@/hooks/useAiGradingAvailability"
import { formatUsd, summarizeRunCosts } from "@/lib/aiUsageCost"
import { aiGradingSessionsQuery } from "@/queries/aiGrading"
import { aiPricingQuery } from "@/queries/aiProvider"

import { costedRequestsOf } from "./utils/aiProgress"

interface AiExamCostBadgeProps {
  examId: string
}

/**
 * 採点画面のヘッダーの左端に出す、この試験で自分が AI に送った分の費用の概算。
 * AI採点を使える事業者が無いとき・この試験でまだ AI に送っていないときは出さない。
 * 札は押すと小窓が開き、何の費用か・何を含まないかを読める（タッチでも開けるようツールチップにしない）
 */
export function AiExamCostBadge({ examId }: AiExamCostBadgeProps) {
  const { unlockedProviders } = useAiGradingAvailability()
  const isAvailable = unlockedProviders.length > 0
  const { data: sessions } = useQuery({
    ...aiGradingSessionsQuery(examId),
    enabled: isAvailable,
  })
  const { data: pricing } = useQuery({
    ...aiPricingQuery(),
    enabled: isAvailable,
  })
  const requests = useMemo(
    () =>
      (sessions ?? []).flatMap((session) =>
        session.questions.flatMap((question) =>
          costedRequestsOf(question, session)
        )
      ),
    [sessions]
  )
  const summary = useMemo(
    () => (pricing ? summarizeRunCosts(requests, pricing) : null),
    [requests, pricing]
  )
  if (!isAvailable || requests.length === 0 || !summary) return null

  const hasUnpriced = summary.unpriced.length > 0
  return (
    <PopoverTrigger>
      <Button
        variant="ghost"
        size="sm"
        className="gap-1.5 text-sm font-medium text-foreground tabular-nums"
        aria-label={`この試験で自分が AI に送った分の費用（概算） ${formatUsd(summary.pricedUsd)}${hasUnpriced ? "以上" : ""}`}
        data-testid="ai-exam-cost-badge"
      >
        <Wallet className="h-4 w-4" aria-hidden />
        AI 概算 {formatUsd(summary.pricedUsd)}
        {hasUnpriced && "+"}
      </Button>
      <Popover placement="bottom start" className="w-80 max-w-[90vw]">
        <PopoverHeader>
          <PopoverTitle>AI の費用（概算）</PopoverTitle>
          <PopoverDescription>
            この試験で自分が AI に送った分の費用の概算です。
            {hasUnpriced && "単価の無いモデルの分は含みません。"}
          </PopoverDescription>
        </PopoverHeader>
      </Popover>
    </PopoverTrigger>
  )
}
