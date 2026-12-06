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

/** AI が判断している設問の様子（チャットの末尾に、AI の発言として出す） */
export function AiProgressBubble({
  questionLabel,
  progress,
}: AiProgressBubbleProps) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  // 返るはずの判定の数が決まっているとき（すべての答案の判定を頼んだとき）だけ、割合を出す
  const expected = progress.judged?.expected ?? null
  const ratio =
    progress.judged && expected !== null
      ? Math.min(progress.judged.count / Math.max(expected, 1), 1)
      : null

  return (
    <div
      className="w-full max-w-sm space-y-1.5 text-sm"
      role="status"
      aria-label={`${questionLabel} の進み具合`}
    >
      <div className="flex items-center gap-2">
        <Spinner className="size-4 shrink-0 text-muted-foreground" />
        <span>
          {questionLabel}：{progressStageLabel(progress)}
        </span>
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
