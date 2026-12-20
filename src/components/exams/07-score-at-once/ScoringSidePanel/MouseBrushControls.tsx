"use client"

import { TriangleAlert } from "lucide-react"

import { TooltipTriggerIgnoringRestoredFocus } from "@/components/common/TooltipTriggerIgnoringRestoredFocus"
import type { ScaleQuestionState } from "@/components/exams/07-score-at-once/ScaleLevel/hooks/useScaleScoringGate"
import { scaleLevelColorsAt } from "@/components/exams/07-score-at-once/ScaleLevel/utils/scaleLevelAppearance"
import { isMouseBrushCompatibleWithScale } from "@/components/exams/07-score-at-once/ScaleLevel/utils/scaleMouseBrush"
import type { MouseBrushAction } from "@/components/exams/07-score-at-once/types"
import { Button } from "@/components/ui/button"
import { Toggle } from "@/components/ui/toggle"
import { Tooltip } from "@/components/ui/tooltip"
import { useScoringStatusColors } from "@/hooks/07-score-at-once/useScoringStatusColors"

import {
  BRUSH_BUTTONS,
  MOUSE_BRUSH_BUTTONS,
  STATUS_MAP,
} from "./scoringToolbarButtons"

/** ブラシのボタンの見た目（採点状態のブラシと類型のブラシで揃える） */
// 選んでいるかは react-aria のトグルが付ける data-selected で引く。地の色はブラシの色（style）なので、選択中は枠（ring）で見せる
const BRUSH_ITEM_CLASS_NAME =
  "flex h-12 flex-col gap-1 rounded-md border-2 shadow-xs not-data-selected:opacity-60 not-data-selected:hover:opacity-80 data-selected:ring-2 data-selected:ring-blue-500 data-selected:ring-offset-1"

/** 類型方式でない設問の類型（毎回作り直さない） */
const NO_SCALE_LEVELS: ScaleQuestionState["scaleLevels"] = []

/**
 * マウスモードの採点ブラシの選択と、表示中の未採点の一括採点。
 *
 * 類型方式の設問では、選択のあとに類型ごとのブラシ（記号・点数を類型の色で）を並べ、
 * 正答・誤答・部分点・部分点入力のブラシは出さない（保留・無答・Wマークは残す。docs/vlm-grading-design.md §4-8-6）
 */
export function MouseBrushControls({
  mouseBrush,
  onMouseBrushChange,
  mouseScaleLevelId,
  onMouseScaleLevelSelect,
  scaleQuestion,
  visibleUnscoredCount,
  hiddenUnscoredCount,
  onBatchScoreVisibleUnscored,
}: {
  /** 今の設問で効くブラシ（効かないブラシは「選択」に読み替え済み） */
  mouseBrush: MouseBrushAction
  onMouseBrushChange?: (brush: MouseBrushAction) => void
  /** 類型のブラシが付ける類型（類型のブラシのときだけ値を持つ） */
  mouseScaleLevelId: string | null
  onMouseScaleLevelSelect?: (scaleLevelId: string) => void
  scaleQuestion?: ScaleQuestionState
  visibleUnscoredCount: number
  hiddenUnscoredCount: number
  onBatchScoreVisibleUnscored?: (status: MouseBrushAction) => void
}) {
  const scoringColors = useScoringStatusColors()
  const isScaleQuestion = scaleQuestion?.isScaleQuestion ?? false
  const scaleLevels = scaleQuestion?.isScaleQuestion
    ? scaleQuestion.scaleLevels
    : NO_SCALE_LEVELS
  const brushButtons = isScaleQuestion
    ? MOUSE_BRUSH_BUTTONS.filter((button) =>
        isMouseBrushCompatibleWithScale(button.status)
      )
    : MOUSE_BRUSH_BUTTONS
  // 選択を先頭に、類型のブラシをそのすぐ後に並べる
  const selectButtons = brushButtons.filter(
    (button) => button.status === "select"
  )
  const statusButtons = brushButtons.filter(
    (button) => button.status !== "select"
  )
  const selectedScaleLevel =
    mouseBrush === "scale_level"
      ? scaleLevels.find((scaleLevel) => scaleLevel.id === mouseScaleLevelId)
      : undefined
  const batchLabel =
    mouseBrush === "scale_level"
      ? selectedScaleLevel?.label
      : mouseBrush === "select" || mouseBrush === "partial_modal"
        ? undefined
        : (BRUSH_BUTTONS.find((button) => button.status === mouseBrush)
            ?.label ?? mouseBrush)

  const renderBrushButton = (button: (typeof MOUSE_BRUSH_BUTTONS)[number]) => {
    const Icon = button.icon
    const colors =
      button.status === "select"
        ? { bg: "#e5e7eb", text: "#374151" }
        : button.status === "partial_modal"
          ? scoringColors[STATUS_MAP.partial]
          : scoringColors[STATUS_MAP[button.status]]
    return (
      <TooltipTriggerIgnoringRestoredFocus key={button.status} delay={300}>
        <Toggle
          isSelected={mouseBrush === button.status}
          // 選択中のものをもう一度押しても外さない（どれかが必ず選ばれている）
          onChange={(isSelected) => {
            if (isSelected) onMouseBrushChange?.(button.status)
          }}
          className={BRUSH_ITEM_CLASS_NAME}
          style={{
            backgroundColor: colors.bg,
            color: colors.text,
            borderColor: colors.bg,
          }}
        >
          <Icon className="h-4 w-4" />
          <div className="text-xs">{button.label}</div>
        </Toggle>
        <Tooltip>
          <div className="text-center">
            <div className="font-medium">{button.description}</div>
          </div>
        </Tooltip>
      </TooltipTriggerIgnoringRestoredFocus>
    )
  }

  return (
    <>
      {/* ブラシ選択 */}
      <div>
        <div className="mb-1 text-xs font-medium text-gray-600">
          クリック時の採点ブラシ
        </div>
        {/* 採点画面はキーボード優先。Tab で1つずつ辿れる並びを保つため、矢印キーで移る ToggleGroup（ToggleButtonGroup）は使わず、Toggle を並べる */}
        <div
          role="group"
          aria-label="クリック時の採点ブラシ"
          className="grid w-full grid-cols-4 gap-2"
        >
          {selectButtons.map(renderBrushButton)}
          {scaleLevels.map((scaleLevel, order) => {
            const colors = scaleLevelColorsAt(order)
            // 説明は上の類型のボタン（ScaleLevelButtons）と、並びの下の「選んでいるブラシ」に全文で出るので、ツールチップは付けない
            return (
              <Toggle
                key={scaleLevel.id}
                // 類型のブラシは「類型のブラシ」と「どの類型か」を分けて持つ
                isSelected={selectedScaleLevel?.id === scaleLevel.id}
                onChange={(isSelected) => {
                  if (isSelected) onMouseScaleLevelSelect?.(scaleLevel.id)
                }}
                aria-label={`類型 ${scaleLevel.label}（${scaleLevel.score}点）`}
                className={BRUSH_ITEM_CLASS_NAME}
                style={{
                  backgroundColor: colors.bg,
                  color: colors.text,
                  borderColor: colors.bg,
                }}
              >
                <div className="text-sm font-bold">{scaleLevel.label}</div>
                <div className="text-xs">{scaleLevel.score}点</div>
              </Toggle>
            )
          })}
          {statusButtons.map(renderBrushButton)}
        </div>
        {/* 選んでいる類型の説明（タイルには記号と点しか出ないので、説明を全文で添える） */}
        {selectedScaleLevel && (
          <div className="mt-1.5 text-xs wrap-break-word whitespace-normal text-gray-600">
            選んでいるブラシ: {selectedScaleLevel.label}（
            {selectedScaleLevel.score}点）{selectedScaleLevel.description}
          </div>
        )}
      </div>

      {/* 一括採点ボタン（付けられるブラシの選択時のみ） */}
      {onBatchScoreVisibleUnscored &&
        visibleUnscoredCount > 0 &&
        batchLabel !== undefined && (
          <div className="space-y-1">
            <Button
              variant="outline"
              size="sm"
              className="w-full text-xs"
              onPress={() => onBatchScoreVisibleUnscored(mouseBrush)}
            >
              表示中の未採点{visibleUnscoredCount}件を{batchLabel}にする
            </Button>
            {hiddenUnscoredCount > 0 && (
              <div className="flex items-center gap-1 text-[10px] text-amber-600">
                <TriangleAlert className="h-3 w-3" />
                非表示の未採点が{hiddenUnscoredCount}件あります
              </div>
            )}
          </div>
        )}
    </>
  )
}
