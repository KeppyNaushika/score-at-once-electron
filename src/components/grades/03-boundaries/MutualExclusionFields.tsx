"use client"

import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import type { GradeConstraintInput } from "@/types/grade.types"

interface MutualExclusionFieldsProps {
  /** 同時に現れてはいけないラベル集合 */
  exclusionLabels: string[]
  /** 境界セットに登場する全ラベル（選択肢） */
  labels: string[]
  onChange: (patch: Partial<GradeConstraintInput>) => void
}

export function MutualExclusionFields({
  exclusionLabels,
  labels,
  onChange,
}: MutualExclusionFieldsProps) {
  const displayLabels = labels.length > 0 ? labels : exclusionLabels
  const toggle = (label: string) => {
    const next = exclusionLabels.includes(label)
      ? exclusionLabels.filter((existingLabel) => existingLabel !== label)
      : [...exclusionLabels, label]
    onChange({ exclusionLabels: next })
  }
  return (
    <div className="space-y-2 text-sm">
      <Label className="text-xs text-muted-foreground">
        同時に現れてはいけない成績評価記号（2つ以上選択）
      </Label>
      <div className="flex flex-wrap gap-2">
        {displayLabels.map((label) => {
          const active = exclusionLabels.includes(label)
          return (
            <Button
              key={label}
              variant="ghost"
              onPress={() => toggle(label)}
              aria-pressed={active}
              className={`h-auto rounded border px-3 py-1 text-sm font-normal ${
                active
                  ? "border-primary bg-primary/10 font-medium text-foreground"
                  : "text-muted-foreground"
              }`}
            >
              {label}
            </Button>
          )
        })}
      </div>
      <p className="text-xs text-muted-foreground">
        観点の中に選択した成績評価記号のうち2種以上が現れたら違反とみなします。
      </p>
    </div>
  )
}
