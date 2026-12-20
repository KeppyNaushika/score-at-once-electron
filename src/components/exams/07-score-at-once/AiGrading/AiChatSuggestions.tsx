"use client"

import type { ComponentProps, ReactNode } from "react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

interface AiChatSuggestionsProps {
  children: ReactNode
  className?: string
  "aria-label": string
}

/** 返信の候補の並び（チャットアプリの「候補の返信」と同じく、入力欄の代わりに押して答える） */
export function AiChatSuggestions({
  children,
  className,
  ...props
}: AiChatSuggestionsProps) {
  return (
    <div
      role="group"
      className={cn("flex flex-wrap items-center gap-2", className)}
      {...props}
    >
      {children}
    </div>
  )
}

/** 返信の候補の1つ（丸い枠のボタン） */
export function AiChatSuggestion({
  className,
  variant = "outline",
  size = "sm",
  ...props
}: ComponentProps<typeof Button>) {
  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      className={cn("rounded-full px-4", className)}
      {...props}
    />
  )
}
