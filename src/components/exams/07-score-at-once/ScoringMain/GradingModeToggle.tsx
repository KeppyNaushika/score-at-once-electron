"use client"

import { Bot, Grid3x3, type LucideIcon, User } from "lucide-react"

import type { GradingMode } from "@/components/exams/07-score-at-once/types"
import { Toggle } from "@/components/ui/toggle"
import { useAiGradingAvailability } from "@/hooks/useAiGradingAvailability"

interface GradingModeOption {
  mode: GradingMode
  label: string
  Icon: LucideIcon
}

const MANUAL_GRADING_MODE_OPTIONS: GradingModeOption[] = [
  { mode: "grid", label: "一覧表示", Icon: Grid3x3 },
  { mode: "individual", label: "個別表示", Icon: User },
]

/** AI採点（実験的機能）。同意して API キーを保存した事業者があるときだけ並べる（設計 §10-1） */
const AI_GRADING_MODE_OPTION: GradingModeOption = {
  mode: "ai",
  label: "AI採点",
  Icon: Bot,
}

interface GradingModeToggleProps {
  mode: GradingMode
  onModeChange: (mode: GradingMode) => void
  className?: string
}

export default function GradingModeToggle({
  mode,
  onModeChange,
  className = "",
}: GradingModeToggleProps) {
  const { unlockedProviders } = useAiGradingAvailability()
  const gradingModeOptions =
    unlockedProviders.length > 0
      ? [...MANUAL_GRADING_MODE_OPTIONS, AI_GRADING_MODE_OPTION]
      : MANUAL_GRADING_MODE_OPTIONS

  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <span className="text-sm font-medium text-muted-foreground">
        採点モード:
      </span>
      {/* 採点画面はキーボード優先。Tab で1つずつ辿れる並びを保つため、矢印キーで移る ToggleGroup（ToggleButtonGroup）は使わず、Toggle を並べる */}
      <div
        role="group"
        aria-label="採点モード"
        className="flex w-fit items-center rounded-lg border bg-muted p-1"
      >
        {gradingModeOptions.map((gradingModeOption) => (
          <Toggle
            key={gradingModeOption.mode}
            size="sm"
            isSelected={mode === gradingModeOption.mode}
            // 選択中のものをもう一度押しても外さない（どれかが必ず選ばれている）
            onChange={(isSelected) => {
              if (isSelected) onModeChange(gradingModeOption.mode)
            }}
            className="h-7 min-w-0 flex-1 gap-1 rounded-md px-2 py-1 text-xs aria-pressed:bg-primary aria-pressed:text-primary-foreground data-selected:bg-primary data-selected:text-primary-foreground"
          >
            <gradingModeOption.Icon className="h-3 w-3" />
            {gradingModeOption.label}
          </Toggle>
        ))}
      </div>
    </div>
  )
}
