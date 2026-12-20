"use client"

import { Settings } from "lucide-react"
import { useId } from "react"

import { SidePanelSection } from "@/components/exams/07-score-at-once/ScoringSidePanel/SidePanelSection"
import type { ScoringBehavior } from "@/components/exams/07-score-at-once/types"
import { Label } from "@/components/ui/label"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"

interface ScoringBehaviorSelectorProps {
  behavior: ScoringBehavior
  onBehaviorChange: (behavior: ScoringBehavior) => void
}

export function ScoringBehaviorSelector({
  behavior,
  onBehaviorChange,
}: ScoringBehaviorSelectorProps) {
  const nextStudentLabelId = useId()
  const nextQuestionLabelId = useId()
  return (
    <SidePanelSection icon={Settings} title="採点時の動作">
      {/* ラジオボタングループ */}
      <div className="space-y-2">
        <RadioGroup
          value={behavior}
          aria-label="採点時の動作"
          onChange={(value) =>
            onBehaviorChange(
              value === "next-question" ? "next-question" : "next-student"
            )
          }
        >
          <div className="flex items-center space-x-2">
            <RadioGroupItem
              value="next-student"
              id="next-student"
              aria-labelledby={nextStudentLabelId}
            />
            <Label
              id={nextStudentLabelId}
              htmlFor="next-student"
              className="text-sm"
            >
              次の生徒の同じ設問
            </Label>
          </div>
          <div className="flex items-center space-x-2">
            <RadioGroupItem
              value="next-question"
              id="next-question"
              aria-labelledby={nextQuestionLabelId}
            />
            <Label
              id={nextQuestionLabelId}
              htmlFor="next-question"
              className="text-sm"
            >
              同じ生徒の次の設問
            </Label>
          </div>
        </RadioGroup>
      </div>
    </SidePanelSection>
  )
}
