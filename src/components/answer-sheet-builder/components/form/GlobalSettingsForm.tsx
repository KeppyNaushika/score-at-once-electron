"use client"

import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  type GlobalSettings,
  isMajorNumberPlacement,
  isMajorNumberVerticalAlign,
  isMajorNumberWeight,
  type PaperSettings,
} from "@/types/answerSheetDefinition.types"

import {
  ASB_FONT_FAMILY_OPTIONS,
  PAPER_SIZE_OPTIONS,
  toFontFamilyCss,
} from "../../constants"
import { SliderWithInput } from "./SliderWithInput"

interface GlobalSettingsFormProps {
  settings: GlobalSettings
  /** ヘッダー項目は別の実体なので、ここからは触れない */
  onUpdate: (settings: Partial<PaperSettings>) => void
}

/**
 * グローバル設定フォーム。
 * 用紙サイズ・余白・行高さ・列幅・フォントなどの全体設定を編集する。
 */
export function GlobalSettingsForm({
  settings,
  onUpdate,
}: GlobalSettingsFormProps) {
  return (
    <div className="space-y-4">
      <h3 className="text-sm font-semibold text-muted-foreground">用紙設定</h3>

      {/* 用紙サイズ・向き・大問番号の揃えと置き場所・組み方向（2列で等幅に統一） */}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label className="text-xs">用紙サイズ</Label>
          <Select
            aria-label="用紙サイズ"
            value={settings.paperSize}
            onChange={(key) => {
              const paperSizeOption = PAPER_SIZE_OPTIONS.find(
                (option) => option.value === key
              )
              if (paperSizeOption)
                onUpdate({ paperSize: paperSizeOption.value })
            }}
          >
            <SelectTrigger className="h-8 w-full text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PAPER_SIZE_OPTIONS.map((option) => (
                <SelectItem key={option.value} id={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="text-xs">向き</Label>
          <Select
            aria-label="向き"
            value={settings.orientation}
            onChange={(key) => {
              if (key === "portrait" || key === "landscape") {
                onUpdate({ orientation: key })
              }
            }}
          >
            <SelectTrigger className="h-8 w-full text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem id="portrait">縦</SelectItem>
              <SelectItem id="landscape">横</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="text-xs">大問番号の揃え</Label>
          <Select
            aria-label="大問番号の揃え"
            value={settings.majorNumberVerticalAlign}
            onChange={(key) => {
              if (isMajorNumberVerticalAlign(key)) {
                onUpdate({ majorNumberVerticalAlign: key })
              }
            }}
          >
            <SelectTrigger className="h-8 w-full text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem id="top">上揃え</SelectItem>
              <SelectItem id="middle">中央揃え</SelectItem>
              <SelectItem id="bottom">下揃え</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="text-xs">大問番号の置き場所</Label>
          <Select
            aria-label="大問番号の置き場所"
            value={settings.majorNumberPlacement}
            onChange={(key) => {
              if (isMajorNumberPlacement(key)) {
                onUpdate({ majorNumberPlacement: key })
              }
            }}
          >
            <SelectTrigger className="h-8 w-full text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem id="inside">枠の中</SelectItem>
              <SelectItem id="outside">枠の外</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="text-xs">大問番号の太さ</Label>
          <Select
            aria-label="大問番号の太さ"
            value={settings.fonts.majorNumberWeight}
            onChange={(key) => {
              if (isMajorNumberWeight(key)) {
                onUpdate({
                  fonts: { ...settings.fonts, majorNumberWeight: key },
                })
              }
            }}
          >
            <SelectTrigger className="h-8 w-full text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem id="normal">標準</SelectItem>
              <SelectItem id="bold">太字</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label className="text-xs">書字方向</Label>
          <Select
            aria-label="書字方向"
            value={settings.verticalLayout ? "vertical" : "horizontal"}
            onChange={(key) => onUpdate({ verticalLayout: key === "vertical" })}
          >
            <SelectTrigger className="h-8 w-full text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem id="horizontal">横書き</SelectItem>
              <SelectItem id="vertical">縦書き（国語向け）</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* 縦書き時の補足：段組みは上下方向になる */}
      {settings.verticalLayout && settings.multiColumn.enabled && (
        <p className="text-[10px] text-muted-foreground">
          縦書きでは段組みが上下方向（上下{settings.multiColumn.columnCount}
          段）になります。
        </p>
      )}

      {/* マージン */}
      <div className="space-y-2">
        <Label className="text-xs">余白 (mm)</Label>
        {(
          [
            ["top", "上"],
            ["bottom", "下"],
            ["left", "左"],
            ["right", "右"],
          ] as const
        ).map(([side, label]) => (
          <SliderWithInput
            key={side}
            label={label}
            value={settings.margins[side]}
            min={0}
            max={50}
            step={1}
            onChange={(v) =>
              onUpdate({ margins: { ...settings.margins, [side]: v } })
            }
          />
        ))}
      </div>

      {/* 行高さ */}
      <div className="space-y-2">
        <Label className="text-xs">基本行高さ (mm)</Label>
        <SliderWithInput
          label=""
          value={settings.baseRowHeight}
          min={5}
          max={50}
          step={1}
          onChange={(v) => onUpdate({ baseRowHeight: v })}
        />
      </div>

      {/* 列幅 */}
      <div className="space-y-2">
        <Label className="text-xs">列幅 (mm)</Label>
        <SliderWithInput
          label="大問番号"
          value={settings.columnWidths.majorNumber}
          min={5}
          max={30}
          step={1}
          onChange={(v) =>
            onUpdate({
              columnWidths: { ...settings.columnWidths, majorNumber: v },
            })
          }
        />
        <SliderWithInput
          label="小問番号"
          value={settings.columnWidths.subNumber}
          min={5}
          max={30}
          step={1}
          onChange={(v) =>
            onUpdate({
              columnWidths: { ...settings.columnWidths, subNumber: v },
            })
          }
        />
        <SliderWithInput
          label="枝問番号"
          value={settings.columnWidths.branchNumber}
          min={5}
          max={30}
          step={1}
          onChange={(v) =>
            onUpdate({
              columnWidths: { ...settings.columnWidths, branchNumber: v },
            })
          }
        />
      </div>

      {/* スペーシング */}
      <div className="space-y-2">
        <Label className="text-xs">スペーシング (mm)</Label>
        <SliderWithInput
          label="大問間"
          value={settings.spacing.majorQuestionSpacing}
          min={0}
          max={20}
          step={1}
          onChange={(v) =>
            onUpdate({
              spacing: { ...settings.spacing, majorQuestionSpacing: v },
            })
          }
        />
        <SliderWithInput
          label="ヘッダー"
          value={settings.spacing.headerHeight}
          min={0}
          max={50}
          step={1}
          onChange={(v) =>
            onUpdate({
              spacing: { ...settings.spacing, headerHeight: v },
            })
          }
        />
      </div>

      {/* 書体 */}
      <div className="space-y-2">
        <Label className="text-xs">書体</Label>
        <Select
          aria-label="書体"
          value={
            ASB_FONT_FAMILY_OPTIONS.find(
              (option) => option.value === settings.fonts.family
            )?.value ?? ASB_FONT_FAMILY_OPTIONS[0].value
          }
          onChange={(key) => {
            const fontFamilyOption = ASB_FONT_FAMILY_OPTIONS.find(
              (option) => option.value === key
            )
            if (fontFamilyOption)
              onUpdate({
                fonts: { ...settings.fonts, family: fontFamilyOption.value },
              })
          }}
        >
          <SelectTrigger className="h-8 w-full text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ASB_FONT_FAMILY_OPTIONS.map((option) => (
              <SelectItem
                key={option.value}
                id={option.value}
                style={{ fontFamily: toFontFamilyCss(option.value) }}
              >
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-[10px] text-muted-foreground">
          番号・ヘッダー・セル内の文字すべてに使います。数式の書体は変わりません。
        </p>
      </div>

      {/* フォントサイズ */}
      <div className="space-y-2">
        <Label className="text-xs">フォントサイズ (pt)</Label>
        <SliderWithInput
          label="テキスト"
          value={settings.fonts.defaultSize}
          min={2}
          max={24}
          step={0.5}
          onChange={(v) =>
            onUpdate({ fonts: { ...settings.fonts, defaultSize: v } })
          }
        />
        <SliderWithInput
          label="大問番号"
          value={settings.fonts.majorNumberSize}
          min={2}
          max={24}
          step={0.5}
          onChange={(v) =>
            onUpdate({ fonts: { ...settings.fonts, majorNumberSize: v } })
          }
        />
        <SliderWithInput
          label="小問番号"
          value={settings.fonts.subNumberSize}
          min={2}
          max={24}
          step={0.5}
          onChange={(v) =>
            onUpdate({ fonts: { ...settings.fonts, subNumberSize: v } })
          }
        />
        <SliderWithInput
          label="枝問番号"
          value={settings.fonts.branchNumberSize}
          min={2}
          max={24}
          step={0.5}
          onChange={(v) =>
            onUpdate({ fonts: { ...settings.fonts, branchNumberSize: v } })
          }
        />
      </div>
    </div>
  )
}
