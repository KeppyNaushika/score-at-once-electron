"use client"

import { Eye, EyeOff } from "lucide-react"
import { useCallback } from "react"

import { useKeyBindings } from "@/components/exams/07-score-at-once/hooks/useKeyBindings"
import type {
  MasterAnswerDisplayMode,
  MasterAnswerKeyBehavior,
} from "@/components/exams/07-score-at-once/types"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Slider } from "@/components/ui/slider"
import { Switch } from "@/components/ui/switch"
import { useSlidingValue } from "@/hooks/useSlidingValue"
import { formatKeyForDisplay } from "@/lib/shortcutCatalog"

import { ShortcutTooltip } from "./ShortcutTooltip"
import { SidePanelSection } from "./SidePanelSection"

interface MasterAnswerControlsProps {
  displayMode: MasterAnswerDisplayMode
  opacity: number
  keyBehavior: MasterAnswerKeyBehavior
  masterAnswerVisible: boolean
  onDisplayModeChange: (mode: MasterAnswerDisplayMode) => void
  onOpacityChange: (opacity: number) => void
  onKeyBehaviorChange: (behavior: MasterAnswerKeyBehavior) => void
  onToggleMasterAnswer: () => void
  onMasterAnswerShow?: () => void
  onMasterAnswerHide?: () => void
}

const DISPLAY_MODE_OPTIONS: {
  value: MasterAnswerDisplayMode
  label: string
}[] = [
  { value: "off", label: "非表示" },
  { value: "overlay", label: "オーバーレイ" },
  { value: "split-horizontal", label: "左右分割" },
  { value: "split-vertical", label: "上下分割" },
]

export function MasterAnswerControls({
  displayMode,
  opacity,
  keyBehavior,
  masterAnswerVisible,
  onDisplayModeChange,
  onOpacityChange,
  onKeyBehaviorChange,
  onToggleMasterAnswer,
  onMasterAnswerShow,
  onMasterAnswerHide,
}: MasterAnswerControlsProps) {
  const { keyBindings } = useKeyBindings()
  const toggleKey = formatKeyForDisplay(
    keyBindings["view.toggleMasterAnswer"] || "X"
  )

  // つまみを動かしている間は書かず、離したときに1回だけ書く
  const opacitySlider = useSlidingValue(opacity, onOpacityChange)

  // hold-to-show: 押し始めで表示、離す（またはボタンの外へ外れる）と非表示
  const handlePressStart = useCallback(() => {
    if (keyBehavior === "hold-to-show") {
      onMasterAnswerShow?.()
    }
  }, [keyBehavior, onMasterAnswerShow])

  const handlePressEnd = useCallback(() => {
    if (keyBehavior === "hold-to-show") {
      onMasterAnswerHide?.()
    }
  }, [keyBehavior, onMasterAnswerHide])

  const handlePress = useCallback(() => {
    if (keyBehavior === "toggle") {
      onToggleMasterAnswer()
    }
  }, [keyBehavior, onToggleMasterAnswer])

  return (
    <SidePanelSection icon={Eye} title="模範解答">
      <div className="space-y-3">
        {/* 表示モード + 表示ボタン（横並び） */}
        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1 space-y-1">
            <Label className="text-xs">表示モード</Label>
            <Select
              aria-label="表示モード"
              value={displayMode}
              onChange={(key) => {
                const selectedOption = DISPLAY_MODE_OPTIONS.find(
                  (option) => option.value === key
                )
                if (selectedOption) onDisplayModeChange(selectedOption.value)
              }}
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DISPLAY_MODE_OPTIONS.map((option) => (
                  <SelectItem key={option.value} id={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {displayMode !== "off" && (
            <ShortcutTooltip
              description="模範解答の表示切替"
              keys={[toggleKey]}
            >
              <Button
                variant={masterAnswerVisible ? "default" : "outline"}
                size="sm"
                className="h-8 shrink-0 px-3"
                aria-label="模範解答の表示切替"
                onPress={handlePress}
                onPressStart={handlePressStart}
                onPressEnd={handlePressEnd}
              >
                {masterAnswerVisible ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </Button>
            </ShortcutTooltip>
          )}
        </div>

        {/* 不透明度スライダー（overlay時のみ） */}
        {displayMode === "overlay" && (
          <div className="space-y-1">
            <Label className="text-xs">不透明度: {opacitySlider.shown}%</Label>
            <Slider
              aria-label="不透明度"
              {...opacitySlider.sliderProps}
              minValue={5}
              maxValue={100}
              step={5}
              className="py-1"
            />
          </div>
        )}

        {/* キー動作 */}
        {displayMode !== "off" && (
          <div className="flex items-center justify-between">
            <Label className="text-xs">押し続けて表示</Label>
            <Switch
              aria-label="押し続けて表示"
              isSelected={keyBehavior === "hold-to-show"}
              onChange={(checked) =>
                onKeyBehaviorChange(checked ? "hold-to-show" : "toggle")
              }
            />
          </div>
        )}
      </div>
    </SidePanelSection>
  )
}
