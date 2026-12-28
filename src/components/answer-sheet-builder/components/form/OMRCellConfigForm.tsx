"use client"

import { Scan } from "lucide-react"
import { useCallback, useMemo, useState } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import {
  CHOICE_LABEL_PRESETS,
  detectChoiceLabelPreset,
} from "@/lib/omr/omrChoiceLabelPresets"
import {
  clampOmrChoiceCount,
  MAX_OMR_CHOICES,
  MIN_OMR_CHOICES,
} from "@/lib/omr/omrChoiceLimits"
import type { OMRCellConfig, OMRChoiceConfig } from "@/types/omr.types"

interface OMRCellConfigFormProps {
  config?: OMRCellConfig
  onChange: (config: OMRCellConfig | undefined) => void
}

export function OMRCellConfigForm({
  config,
  onChange,
}: OMRCellConfigFormProps) {
  const enabled = !!config

  const handleToggle = useCallback(
    (checked: boolean) => {
      if (checked) {
        onChange({
          type: "choice",
          numChoices: 4,
          labels: CHOICE_LABEL_PRESETS[0].labels.slice(0, 4),
          correctAnswers: [],
          layout: "horizontal",
        })
      } else {
        onChange(undefined)
      }
    },
    [onChange]
  )

  const choiceConfig = config?.type === "choice" ? config : null

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <Scan className="h-3.5 w-3.5 text-muted-foreground" />
          <Label className="text-xs text-muted-foreground">マーク欄</Label>
        </div>
        <Switch
          aria-label="マーク欄"
          isSelected={enabled}
          onChange={handleToggle}
        />
      </div>

      {enabled && config && (
        <div className="ml-2 space-y-1.5 border-l-2 border-muted pl-3">
          {/* 選択式設定 */}
          {choiceConfig && (
            <ChoiceConfigFields config={choiceConfig} onChange={onChange} />
          )}
        </div>
      )}
    </div>
  )
}

function ChoiceConfigFields({
  config,
  onChange,
}: {
  config: OMRChoiceConfig
  onChange: (config: OMRCellConfig) => void
}) {
  const detectedPresetValue = useMemo(
    () => detectChoiceLabelPreset(config.labels),
    [config.labels]
  )

  // 「カスタム」を明示的に選択中かどうか。
  // detectPreset はラベルがどのプリセットにも一致しない場合のみ "custom" を返すため、
  // プリセット由来のラベルからカスタムへ切り替えるにはこのフラグが必要。
  const [forceCustom, setForceCustom] = useState(
    () => detectedPresetValue === "custom"
  )
  const isCustom = forceCustom || detectedPresetValue === "custom"
  const currentPresetValue = isCustom ? "custom" : detectedPresetValue

  // カスタム入力用のローカルステート
  const [customInput, setCustomInput] = useState(() =>
    isCustom ? config.labels.join(",") : ""
  )

  return (
    <>
      {/* ラベルプリセット */}
      <div className="flex items-center gap-1.5">
        <Label className="min-w-12 text-xs text-muted-foreground">ラベル</Label>
        <Select
          aria-label="ラベル"
          value={currentPresetValue}
          onChange={(preset) => {
            if (preset === "custom") {
              setForceCustom(true)
              setCustomInput(config.labels.join(","))
              return
            }
            setForceCustom(false)
            const matchedPreset = CHOICE_LABEL_PRESETS.find(
              (presetOption) => presetOption.value === preset
            )
            if (matchedPreset) {
              const labels = matchedPreset.labels.slice(
                0,
                Math.max(2, matchedPreset.labels.length)
              )
              onChange({
                ...config,
                numChoices: labels.length,
                labels,
                correctAnswers: config.correctAnswers.filter(
                  (i) => i < labels.length
                ),
              })
            }
          }}
        >
          <SelectTrigger className="h-7 w-44 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {CHOICE_LABEL_PRESETS.map((preset) => (
              <SelectItem key={preset.value} id={preset.value}>
                {preset.displayName}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* カスタムラベル入力 */}
      {isCustom && (
        <div className="flex items-center gap-1.5">
          <Label className="min-w-12 text-xs text-muted-foreground">入力</Label>
          <Input
            className="h-7 w-44 text-xs"
            value={customInput}
            placeholder="例: +,-,±"
            onChange={(e) => {
              const value = e.target.value
              setCustomInput(value)
              const labels = value
                .split(",")
                .map((label) => label.trim())
                .filter((label) => label.length > 0)
              if (labels.length >= 2) {
                onChange({
                  ...config,
                  numChoices: labels.length,
                  labels,
                  correctAnswers: config.correctAnswers.filter(
                    (i) => i < labels.length
                  ),
                })
              }
            }}
          />
        </div>
      )}

      {/* 選択肢数（プリセット時のみ調整可能） */}
      {!isCustom && (
        <div className="flex items-center gap-1.5">
          <Label className="min-w-12 text-xs text-muted-foreground">
            選択肢数
          </Label>
          <Input
            type="number"
            className="h-7 w-14 [appearance:textfield] rounded px-1.5 text-center text-xs md:text-xs [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            value={config.numChoices}
            min={MIN_OMR_CHOICES}
            max={MAX_OMR_CHOICES}
            onChange={(e) => {
              const n = clampOmrChoiceCount(Number(e.target.value), 4)
              const preset = CHOICE_LABEL_PRESETS.find(
                (p) => p.value === currentPresetValue
              )
              const labels = (
                preset?.labels ?? CHOICE_LABEL_PRESETS[0].labels
              ).slice(0, n)
              onChange({
                ...config,
                numChoices: n,
                labels,
                correctAnswers: config.correctAnswers.filter((i) => i < n),
              })
            }}
          />
        </div>
      )}

      {/* 配置方向 */}
      <div className="flex items-center gap-1.5">
        <Label className="min-w-12 text-xs text-muted-foreground">配置</Label>
        <Select
          aria-label="配置"
          value={config.layout}
          onChange={(key) => {
            if (key === "horizontal" || key === "vertical") {
              onChange({ ...config, layout: key })
            }
          }}
        >
          <SelectTrigger className="h-7 w-44 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem id="horizontal">横</SelectItem>
            <SelectItem id="vertical">縦</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* 正解選択 */}
      <div className="flex items-start gap-1.5">
        <Label className="mt-1 min-w-12 text-xs text-muted-foreground">
          正解
        </Label>
        <div className="flex flex-wrap gap-1">
          {config.labels.map((label, idx) => {
            const isSelected = config.correctAnswers.includes(idx)
            return (
              <Button
                key={idx}
                variant="ghost"
                aria-pressed={isSelected}
                className={`h-6 min-w-6 rounded border px-1 text-xs font-normal ${
                  isSelected
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-muted text-muted-foreground hover:border-primary/50"
                }`}
                onPress={() => {
                  const next = isSelected
                    ? config.correctAnswers.filter((i) => i !== idx)
                    : [...config.correctAnswers, idx]
                  onChange({ ...config, correctAnswers: next })
                }}
              >
                {label}
              </Button>
            )
          })}
        </div>
      </div>
    </>
  )
}
