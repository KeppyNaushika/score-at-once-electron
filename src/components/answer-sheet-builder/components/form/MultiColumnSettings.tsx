"use client"

import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import type {
  GlobalSettings,
  MultiColumnConfig,
  PaperSettings,
} from "@/types/answerSheetDefinition.types"

import { SliderWithInput } from "./SliderWithInput"

interface MultiColumnSettingsProps {
  settings: GlobalSettings
  /** ヘッダー項目は別の実体なので、ここからは触れない */
  onUpdate: (settings: Partial<PaperSettings>) => void
  /** 縦組みレイアウトか（段が上下方向に分割される旨を案内する） */
  vertical?: boolean
}

export function MultiColumnSettings({
  settings,
  onUpdate,
  vertical = false,
}: MultiColumnSettingsProps) {
  const multiColumn = settings.multiColumn

  const update = (partial: Partial<MultiColumnConfig>) => {
    onUpdate({ multiColumn: { ...multiColumn, ...partial } })
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <Label className="text-xs font-semibold">段組み</Label>
        <Switch
          aria-label="段組み"
          isSelected={multiColumn.enabled}
          onChange={(enabled) => update({ enabled })}
        />
      </div>

      {multiColumn.enabled && (
        <div className="space-y-2 pl-1">
          {vertical && (
            <p className="text-[10px] leading-snug text-muted-foreground">
              縦組みでは段が上下方向に分割されます（例: 2段＝上下2段）。
            </p>
          )}
          <div>
            <Label className="text-xs">段数</Label>
            <Select
              aria-label="段数"
              value={multiColumn.columnCount}
              onChange={(key) => {
                if (key === 2 || key === 3) update({ columnCount: key })
              }}
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem id={2}>2段</SelectItem>
                <SelectItem id={3}>3段</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <SliderWithInput
            label="段間余白"
            value={multiColumn.columnGapMm}
            min={0}
            max={30}
            step={1}
            onChange={(v) => update({ columnGapMm: v })}
          />

          <div>
            <Label className="text-xs">仕切り線</Label>
            <Select
              aria-label="仕切り線"
              value={multiColumn.dividerLine ?? "none"}
              onChange={(key) => {
                if (key === "none") {
                  update({ dividerLine: null })
                } else if (
                  key === "solid" ||
                  key === "dashed" ||
                  key === "dotted"
                ) {
                  update({ dividerLine: key })
                }
              }}
            >
              <SelectTrigger className="h-8 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem id="none">なし</SelectItem>
                <SelectItem id="solid">実線</SelectItem>
                <SelectItem id="dashed">破線</SelectItem>
                <SelectItem id="dotted">点線</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      )}
    </div>
  )
}
