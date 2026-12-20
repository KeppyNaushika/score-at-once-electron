"use client"

import { Hash, Pin } from "lucide-react"
import Image from "next/image"
import { useId } from "react"

import { getMarkImagePath } from "@/components/exams/09-export/components/scoring-mark-settings/utils/scoringMarkUtils"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { SCORING_STATUS_LABELS } from "@/lib/shared/scoringStatusLabels"
import type { AnswerOverlayVisibility } from "@/types/scoringOverlay.types"
import {
  SCORING_STATUSES,
  type ScoringStatus,
} from "@/types/scoringStatus.types"

interface StatusDisplaySectionProps {
  visibility: Record<ScoringStatus, AnswerOverlayVisibility>
  onMarkStatusChange: (status: ScoringStatus, show: boolean) => void
  onScoreStatusChange: (status: ScoringStatus, show: boolean) => void
}

export function StatusDisplaySection({
  visibility,
  onMarkStatusChange,
  onScoreStatusChange,
}: StatusDisplaySectionProps) {
  const labelIdPrefix = useId()
  return (
    <div className="grid grid-cols-2 gap-6">
      {/* 左側：採点マーク表示対象 */}
      <div className="space-y-3">
        <Label
          id={`${labelIdPrefix}-mark-heading`}
          className="flex items-center gap-1.5 text-sm font-medium"
        >
          <Pin className="h-4 w-4 text-muted-foreground" />
          採点マーク表示対象
        </Label>
        <div className="space-y-2">
          {SCORING_STATUSES.map((status) => {
            const markImagePath = getMarkImagePath(status)
            return (
              <div
                key={`mark-${status}`}
                className="flex items-center space-x-3"
              >
                <Checkbox
                  id={`mark-${status}`}
                  aria-labelledby={`${labelIdPrefix}-mark-heading ${labelIdPrefix}-mark-${status}`}
                  isSelected={visibility[status].showMark}
                  onChange={(checked) => onMarkStatusChange(status, checked)}
                />
                <div className="flex items-center space-x-2">
                  {markImagePath === null ? (
                    // 類型評価は記号（A/B/C など）を文字で印刷する。見本は記号の例
                    <span className="flex h-6 w-6 items-center justify-center text-base font-bold text-red-600">
                      A
                    </span>
                  ) : (
                    <Image
                      src={markImagePath}
                      alt={SCORING_STATUS_LABELS[status]}
                      className="h-6 w-6"
                      width={24}
                      height={24}
                      unoptimized
                    />
                  )}
                  <Label
                    id={`${labelIdPrefix}-mark-${status}`}
                    htmlFor={`mark-${status}`}
                    className="cursor-pointer text-sm"
                  >
                    {SCORING_STATUS_LABELS[status]}
                  </Label>
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* 右側：点数表示対象 */}
      <div className="space-y-3">
        <Label
          id={`${labelIdPrefix}-score-heading`}
          className="flex items-center gap-1.5 text-sm font-medium"
        >
          <Hash className="h-4 w-4 text-muted-foreground" />
          点数表示対象
        </Label>
        <div className="space-y-2">
          {SCORING_STATUSES.map((status) => (
            <div
              key={`score-${status}`}
              className="flex items-center space-x-3"
            >
              <Checkbox
                id={`score-${status}`}
                aria-labelledby={`${labelIdPrefix}-score-heading ${labelIdPrefix}-score-${status}`}
                isSelected={visibility[status].showScore}
                onChange={(checked) => onScoreStatusChange(status, checked)}
              />
              <div className="flex items-center space-x-2">
                <span className="flex h-6 w-6 items-center justify-center rounded border text-sm font-bold text-red-600">
                  10
                </span>
                <Label
                  id={`${labelIdPrefix}-score-${status}`}
                  htmlFor={`score-${status}`}
                  className="cursor-pointer text-sm"
                >
                  {SCORING_STATUS_LABELS[status]}
                </Label>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
