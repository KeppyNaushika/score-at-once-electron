"use client"

import {
  ChevronDown,
  ChevronRight,
  ListChecks,
  TriangleAlert,
} from "lucide-react"

import { SCORING_METHOD_LABELS } from "@/components/exams/07-score-at-once/Rubric/utils/rubricEffectLabel"
import { Button } from "@/components/ui/button"
import type { CropRegionRow } from "@/queries/cropRegion"
import { toScoringMethod } from "@/types/rubric.types"

interface ScoringMethodToggleButtonProps {
  region: Pick<CropRegionRow, "scoringMethod" | "scoreScaleId">
  expanded: boolean
  onToggle: () => void
}

/**
 * 設問の行の「採点方式」のマス。閉じていても方式が分かるよう名前を出し、押すと行の中を開く。
 * 類型方式なのに類型表を選んでいない設問は類型を選べないので、閉じていても ⚠ とボタンの名前で
 * 知らせる。理由と直し方は、開いた行の中（ScoreScalePicker の類型表の欄）に出す
 */
export function ScoringMethodToggleButton({
  region,
  expanded,
  onToggle,
}: ScoringMethodToggleButtonProps) {
  const scoringMethod = toScoringMethod(region.scoringMethod)
  const lacksScoreScale =
    scoringMethod === "scale" && region.scoreScaleId === null

  return (
    <Button
      variant="ghost"
      size="sm"
      aria-expanded={expanded}
      aria-label={
        lacksScoreScale
          ? `${SCORING_METHOD_LABELS[scoringMethod]}（類型表が未選択）`
          : undefined
      }
      // 押下は行（tr）の onClick へ伝わらない（react-aria の press は伝播を止める）
      onPress={onToggle}
      className={`h-7 gap-1 px-2 text-xs ${
        scoringMethod === "points" ? "text-muted-foreground" : "text-blue-600"
      }`}
    >
      {lacksScoreScale ? (
        <TriangleAlert className="h-3.5 w-3.5 text-amber-600" />
      ) : (
        <ListChecks className="h-3.5 w-3.5" />
      )}
      {SCORING_METHOD_LABELS[scoringMethod]}
      {expanded ? (
        <ChevronDown className="h-3 w-3" />
      ) : (
        <ChevronRight className="h-3 w-3" />
      )}
    </Button>
  )
}
