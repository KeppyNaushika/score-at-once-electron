"use client"

import { useEffect, useState } from "react"

import { Progress } from "@/components/ui/progress"
import { Spinner } from "@/components/ui/spinner"

import {
  type AiQuestionProgress,
  elapsedLabel,
  progressStageLabel,
} from "./utils/aiProgress"

interface AiProgressBubbleProps {
  questionLabel: string
  progress: AiQuestionProgress
}

/** AI が判断している設問の様子（確認のやり取りの中に、AI の吹き出しとして出す） */
export function AiProgressBubble({
  questionLabel,
  progress,
}: AiProgressBubbleProps) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  const ratio = progress.judged
    ? progress.judged.count / Math.max(progress.judged.total, 1)
    : null

  return (
    <div
      className="w-fit max-w-[85%] min-w-64 space-y-1.5 rounded-2xl bg-muted px-3 py-2 text-sm"
      role="status"
      aria-label={`${questionLabel} の進み具合`}
    >
      <div className="flex items-center gap-2">
        <Spinner className="size-4 shrink-0 text-muted-foreground" />
        <span>{progressStageLabel(progress)}</span>
        <span className="ml-auto text-xs text-muted-foreground tabular-nums">
          {elapsedLabel(progress.startedAt, now)}
        </span>
      </div>
      {ratio !== null && (
        <Progress
          value={Math.round(ratio * 100)}
          className="h-1"
          aria-label="書き終えた判定の割合"
        />
      )}
      <p className="text-xs text-muted-foreground">
        答案 {progress.answerCount}件
        {progress.requestCount > 1 &&
          `・依頼 ${progress.requestOrder}／${progress.requestCount}`}
      </p>
    </div>
  )
}
