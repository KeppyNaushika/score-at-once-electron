"use client"

import { BookmarkPlus } from "lucide-react"
import { Focusable } from "react-aria-components"

import { Button } from "@/components/ui/button"
import { HoverCard, HoverCardTrigger } from "@/components/ui/hover-card"
import { Spinner } from "@/components/ui/spinner"
import type { AiPricing } from "@/electron-src/lib/aiGrading/providerCredentialStore"
import { formatUsd, summarizeRunCosts } from "@/lib/aiUsageCost"
import type { AiGradingSessionRow } from "@/queries/aiGrading"

import {
  formatChatTime,
  isAddOnlyMemoryUpdate,
  memoryChangeLines,
  memoryUpdateHeadline,
} from "./utils/aiConversation"

type MemoryUpdateRow = AiGradingSessionRow["memoryUpdates"][number]

interface AiMemoryUpdateRowProps {
  session: AiGradingSessionRow
  update: MemoryUpdateRow
  pricing: AiPricing | undefined
  now: Date
  isBusy: boolean
  onApply: (updateId: string) => void
  onDismiss: (updateId: string) => void
}

/**
 * メモリの見直し（docs/vlm-grading-design.md §3-4c）。AI の発言ではなくアプリの知らせなので、
 * 吹き出しにせず左寄せの行で出す。右に料金と時刻、ホバーで AI の説明を出す。
 * 追加するか聞くときだけ、行の下に「追加する」「追加しない」を出す
 */
export function AiMemoryUpdateRow({
  session,
  update,
  pricing,
  now,
  isBusy,
  onApply,
  onDismiss,
}: AiMemoryUpdateRowProps) {
  const headline = memoryUpdateHeadline(update)
  if (headline === null) return null
  const lines = memoryChangeLines(update.changes)
  const isAddOnly = isAddOnlyMemoryUpdate(update.changes)
  const cost =
    pricing && update.endedAt
      ? summarizeRunCosts(
          [
            {
              provider: session.provider,
              model: session.model,
              mode: "realtime",
              inputTokens: update.inputTokens,
              outputTokens: update.outputTokens,
              cacheReadTokens: update.cacheReadTokens,
              cacheWriteTokens: update.cacheWriteTokens,
            },
          ],
          pricing
        )
      : null
  const details = [
    update.trigger === "teacher"
      ? `先生が選んだ発言：${update.sourceText}`
      : `採点の AI が挙げた決まり：${update.sourceText}`,
    update.replyText,
    update.errorMessage,
    "メモリは「AI採点」の設定の「メモリ」で直せます。",
  ].filter((text) => text !== "")

  return (
    <div className="space-y-1" data-testid="ai-memory-update">
      <HoverCardTrigger delay={200}>
        <Focusable>
          <div
            className="flex cursor-default items-start gap-2 rounded px-1 py-0.5 text-xs text-muted-foreground hover:bg-muted/60"
            tabIndex={0}
          >
            {update.status === "running" ? (
              <Spinner className="mt-0.5 size-3.5 shrink-0" />
            ) : (
              <BookmarkPlus className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            )}
            <div className="min-w-0 flex-1">
              <p
                className={
                  update.status === "proposed" || update.status === "applied"
                    ? "text-foreground"
                    : undefined
                }
              >
                {headline}
              </p>
              {lines.length > 0 && (
                <ul
                  className={
                    update.status === "dismissed"
                      ? "line-through"
                      : "text-foreground"
                  }
                >
                  {lines.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              )}
            </div>
            <span className="shrink-0 tabular-nums">
              {cost
                ? `${formatUsd(cost.pricedUsd)}${cost.unpriced.length > 0 ? "＋" : ""}・`
                : ""}
              {formatChatTime(update.endedAt ?? update.createdAt, now)}
            </span>
          </div>
        </Focusable>
        <HoverCard placement="bottom start" className="w-96 space-y-1 text-xs">
          {details.map((detail) => (
            <p key={detail}>{detail}</p>
          ))}
        </HoverCard>
      </HoverCardTrigger>
      {update.status === "proposed" && (
        <div className="flex gap-2 pl-6">
          <Button
            type="button"
            size="sm"
            isDisabled={isBusy}
            onPress={() => onApply(update.id)}
          >
            {isAddOnly ? "追加する" : "変える"}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            isDisabled={isBusy}
            onPress={() => onDismiss(update.id)}
          >
            {isAddOnly ? "追加しない" : "変えない"}
          </Button>
        </div>
      )}
    </div>
  )
}
