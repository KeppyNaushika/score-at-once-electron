"use client"

import type React from "react"

import { TooltipTriggerIgnoringRestoredFocus } from "@/components/common/TooltipTriggerIgnoringRestoredFocus"
import { Tooltip } from "@/components/ui/tooltip"

interface WithTooltipProps {
  /** Tooltip に出す説明 */
  content: React.ReactNode
  /** Tooltip を付ける要素（ref とイベントを受け取れる、フォーカスできる1要素） */
  children: React.ReactElement
  /** 出す向き（既定は上） */
  side?: "top" | "bottom" | "left" | "right"
  sideOffset?: number
}

/** 1つの要素に Tooltip を付ける。TooltipTriggerIgnoringRestoredFocus・Tooltip の手書きを畳む */
export function WithTooltip({
  content,
  children,
  side,
  sideOffset,
}: WithTooltipProps) {
  return (
    <TooltipTriggerIgnoringRestoredFocus>
      {children}
      <Tooltip placement={side} offset={sideOffset}>
        {content}
      </Tooltip>
    </TooltipTriggerIgnoringRestoredFocus>
  )
}
