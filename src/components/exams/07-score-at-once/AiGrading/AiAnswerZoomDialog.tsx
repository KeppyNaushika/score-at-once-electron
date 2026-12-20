"use client"

import { ChevronLeft, ChevronRight, Minus, Plus, RotateCcw } from "lucide-react"
import { type KeyboardEvent, useState } from "react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import type { QuestionAnswerRegionRow } from "@/queries/cropRegion"

import { AiAnswerCrop } from "./AiAnswerCrop"

/** 拡大して見る答案1件 */
export interface ZoomableAnswer {
  examStudentId: string
  imagePath: string
  /** 「番号 3・山田 太郎」など、見出しに出す答案の呼び方 */
  caption: string
}

interface AiAnswerZoomDialogProps {
  answers: readonly ZoomableAnswer[]
  cropRegion: QuestionAnswerRegionRow
  /** 見ている答案の位置。null なら閉じている */
  index: number | null
  onIndexChange: (index: number | null) => void
}

/** 拡大の倍率（モーダルの幅に合わせた大きさを 1 とする） */
const ZOOM_LEVELS = [1, 1.5, 2, 3, 4] as const

/**
 * チャットの答案を大きく見る。モーダルの中でもさらに拡大でき（＋ − ボタン・+ − キー）、
 * 拡大した画像はスクロールして見る。← → で同じ吹き出しの前後の答案へ、Esc で閉じる
 */
export function AiAnswerZoomDialog({
  answers,
  cropRegion,
  index,
  onIndexChange,
}: AiAnswerZoomDialogProps) {
  const [zoomLevelIndex, setZoomLevelIndex] = useState(0)
  const answer = index === null ? undefined : answers[index]
  const canGoPrevious = index !== null && index > 0
  const canGoNext = index !== null && index < answers.length - 1
  const canZoomIn = zoomLevelIndex < ZOOM_LEVELS.length - 1
  const canZoomOut = zoomLevelIndex > 0
  const zoom = ZOOM_LEVELS[zoomLevelIndex]

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (index === null) return
    if (event.key === "ArrowLeft" && canGoPrevious) {
      event.preventDefault()
      onIndexChange(index - 1)
    }
    if (event.key === "ArrowRight" && canGoNext) {
      event.preventDefault()
      onIndexChange(index + 1)
    }
    if ((event.key === "+" || event.key === "=") && canZoomIn) {
      event.preventDefault()
      setZoomLevelIndex((prev) => prev + 1)
    }
    if (event.key === "-" && canZoomOut) {
      event.preventDefault()
      setZoomLevelIndex((prev) => prev - 1)
    }
  }

  return (
    <Dialog
      isOpen={index !== null}
      onOpenChange={(open) => {
        if (!open) onIndexChange(null)
      }}
      className="h-[95vh] w-[95vw] max-w-none sm:max-w-[95vw]"
    >
      {/* Dialog はキー操作を受け取らないので、包みの div で受ける。開いたときに
          ここへフォーカスを置き、すぐ ← → ＋ − が効くようにする。
          Dialog の中身の箱は外側の display を引き継ぐだけで縦並びにならないので、
          縦の flex と高さ（外側の h から上下の余白 p-6 を引いた分）もこの包みが持つ */}
      <div
        tabIndex={-1}
        autoFocus
        onKeyDown={handleKeyDown}
        className="flex h-[calc(95vh-3rem)] min-h-0 flex-col gap-6 outline-none"
      >
        <DialogHeader>
          <DialogTitle>{answer?.caption}</DialogTitle>
          <DialogDescription>
            ＋ − で拡大・縮小、← → で前後の答案へ移ります。Esc で閉じます。
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center justify-center gap-1">
          <Button
            variant="outline"
            size="icon"
            aria-label="縮小"
            isDisabled={!canZoomOut}
            onPress={() => setZoomLevelIndex((prev) => prev - 1)}
          >
            <Minus className="h-4 w-4" />
          </Button>
          <span className="w-14 text-center text-sm tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
          <Button
            variant="outline"
            size="icon"
            aria-label="拡大"
            isDisabled={!canZoomIn}
            onPress={() => setZoomLevelIndex((prev) => prev + 1)}
          >
            <Plus className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="元の大きさ"
            isDisabled={!canZoomOut}
            onPress={() => setZoomLevelIndex(0)}
          >
            <RotateCcw className="h-4 w-4" />
          </Button>
        </div>
        <div className="flex min-h-0 flex-1 items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            aria-label="前の答案"
            isDisabled={!canGoPrevious}
            onPress={() => index !== null && onIndexChange(index - 1)}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <div className="h-full min-w-0 flex-1 overflow-auto rounded border">
            {answer && (
              <div style={{ width: `${zoom * 100}%` }}>
                <AiAnswerCrop
                  imagePath={answer.imagePath}
                  cropRegion={cropRegion}
                />
              </div>
            )}
          </div>
          <Button
            variant="outline"
            size="icon"
            aria-label="次の答案"
            isDisabled={!canGoNext}
            onPress={() => index !== null && onIndexChange(index + 1)}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
