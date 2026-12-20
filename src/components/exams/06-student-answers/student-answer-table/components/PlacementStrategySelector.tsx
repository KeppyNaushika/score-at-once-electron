"use client"

import type { PlacementStrategySelectorProps } from "@/components/exams/06-student-answers/student-answer-table/types"
import { PLACEMENT_STRATEGIES } from "@/components/exams/06-student-answers/types"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { selectSingleOption } from "@/lib/toggleSelection"

export function PlacementStrategySelector({
  fileOrder,
  onFileOrderChange,
}: PlacementStrategySelectorProps) {
  if (!onFileOrderChange) return null

  return (
    <div className="flex items-center gap-2">
      <span className="text-sm text-gray-600">配置戦略:</span>
      <ToggleGroup
        selectionMode="single"
        disallowEmptySelection
        variant="outline"
        size="sm"
        selectedKeys={[fileOrder]}
        aria-label="配置戦略"
        onSelectionChange={selectSingleOption(
          PLACEMENT_STRATEGIES,
          onFileOrderChange
        )}
      >
        {/* 項目の横幅は「表示」のトグル（PreviewModeToggle）とそろえる */}
        <ToggleGroupItem id="page-first" className="w-20">
          ページ順
        </ToggleGroupItem>
        <ToggleGroupItem id="student-first" className="w-20">
          生徒順
        </ToggleGroupItem>
      </ToggleGroup>
    </div>
  )
}
