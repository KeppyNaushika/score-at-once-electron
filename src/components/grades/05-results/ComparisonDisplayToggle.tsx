"use client"

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { selectSingleOption } from "@/lib/toggleSelection"
import { GRADE_COMPARISON_DISPLAYS } from "@/lib/userPreferences"

import type { ComparisonDisplay } from "./types"

const DISPLAY_LABELS: Record<ComparisonDisplay, string> = {
  none: "なし",
  symbol: "記号",
  highlight: "強調",
}

interface ComparisonDisplayToggleProps {
  display: ComparisonDisplay
  onDisplayChange: (display: ComparisonDisplay) => void
}

/** 変化の表示（比較の記号の出し方）を選ぶボタンの組 */
export function ComparisonDisplayToggle({
  display,
  onDisplayChange,
}: ComparisonDisplayToggleProps) {
  return (
    <div className="flex items-center gap-3">
      <span className="text-sm font-medium">変化の表示</span>
      <ToggleGroup
        selectionMode="single"
        disallowEmptySelection
        variant="outline"
        size="sm"
        spacing={0}
        selectedKeys={[display]}
        aria-label="変化の表示"
        onSelectionChange={selectSingleOption(
          GRADE_COMPARISON_DISPLAYS,
          onDisplayChange
        )}
      >
        {GRADE_COMPARISON_DISPLAYS.map((stepDisplay) => (
          <ToggleGroupItem
            key={stepDisplay}
            id={stepDisplay}
            className="px-2.5 text-xs data-selected:bg-primary data-selected:text-primary-foreground"
          >
            {DISPLAY_LABELS[stepDisplay]}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  )
}
