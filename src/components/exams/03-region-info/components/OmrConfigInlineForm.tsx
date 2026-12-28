"use client"

import { ArrowDown, ArrowUp, Plus, Trash, X } from "lucide-react"
import { useCallback, useState } from "react"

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
import { Toggle } from "@/components/ui/toggle"
import {
  CHOICE_LABEL_PRESETS,
  detectChoiceLabelPreset,
  parseCustomChoiceLabels,
} from "@/lib/omr/omrChoiceLabelPresets"
import { MAX_OMR_CHOICES, MIN_OMR_CHOICES } from "@/lib/omr/omrChoiceLimits"
import type { CropRegionOmrConfigWithOptions } from "@/types/omr.types"

import {
  canBeUnordered,
  moveOmrRow,
  newOmrRowDraft,
  type OmrRowDraft,
  toOmrRowDrafts,
  toSaveRows,
  withChoiceLabelPreset,
  withCustomChoiceLabels,
  withNumChoices,
} from "../utils/omrRowDrafts"

interface OmrConfigInlineFormProps {
  cropRegionId: string
  /** 保存済みのマーク欄の行（無ければ空） */
  savedRows: CropRegionOmrConfigWithOptions[]
  /** 保存済みの順不同 */
  omrRowsUnordered: boolean
  onSave: (data: {
    cropRegionId: string
    omrRowsUnordered: boolean
    rows: ReturnType<typeof toSaveRows>
  }) => Promise<boolean>
  onDelete: (cropRegionId: string) => Promise<boolean>
}

/**
 * 採点枠1つのマーク欄の設定。
 *
 * マーク欄の行を1つ以上持つ。行が2つ以上なら完答（全部の行が合ったときだけ配点が入る）で、
 * 順不同を選べる（plans/compound-answer-design.md §5・§7-2）。
 */
export function OmrConfigInlineForm({
  cropRegionId,
  savedRows,
  omrRowsUnordered,
  onSave,
  onDelete,
}: OmrConfigInlineFormProps) {
  const [rows, setRows] = useState<OmrRowDraft[]>(() =>
    toOmrRowDrafts(savedRows)
  )
  const [unordered, setUnordered] = useState(omrRowsUnordered)
  const [saving, setSaving] = useState(false)

  const isFullCredit = rows.length > 1
  const unorderedSelectable = canBeUnordered(rows)

  const updateRow = (rowKey: string, next: (row: OmrRowDraft) => OmrRowDraft) =>
    setRows((prev) => prev.map((row) => (row.key === rowKey ? next(row) : row)))

  const addRow = () =>
    setRows((prev) => [
      ...prev,
      newOmrRowDraft(prev.at(-1) ?? null, prev.length),
    ])

  const removeRow = (rowKey: string) =>
    setRows((prev) => prev.filter((row) => row.key !== rowKey))

  const handleSave = useCallback(async () => {
    setSaving(true)
    try {
      await onSave({
        cropRegionId,
        omrRowsUnordered: unordered && canBeUnordered(rows),
        rows: toSaveRows(rows, savedRows),
      })
    } finally {
      setSaving(false)
    }
  }, [cropRegionId, unordered, rows, savedRows, onSave])

  const handleDelete = useCallback(async () => {
    await onDelete(cropRegionId)
  }, [onDelete, cropRegionId])

  return (
    <div className="space-y-3 rounded-md border bg-muted/30 p-3">
      <div className="flex items-center justify-between">
        <div className="flex items-baseline gap-3">
          <Label className="text-sm font-semibold">OMR設定</Label>
          <span className="text-xs text-muted-foreground">
            正答のバブルを押して塗ります
          </span>
        </div>
        {savedRows.length > 0 && (
          <Button
            variant="ghost"
            size="sm"
            onPress={handleDelete}
            className="h-7 text-destructive hover:text-destructive"
          >
            <Trash className="mr-1 h-3 w-3" />
            削除
          </Button>
        )}
      </div>

      {rows.map((row, rowIndex) => (
        <OmrRowFields
          key={row.key}
          row={row}
          showRowControls={isFullCredit}
          isFirst={rowIndex === 0}
          isLast={rowIndex === rows.length - 1}
          onChange={(next) => updateRow(row.key, next)}
          onMove={(direction) =>
            setRows((prev) => moveOmrRow(prev, row.key, direction))
          }
          onRemove={() => removeRow(row.key)}
        />
      ))}

      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" size="sm" onPress={addRow} className="h-7">
          <Plus className="mr-1 h-3 w-3" />
          マーク欄の行を足す
        </Button>
        {isFullCredit && (
          <div className="flex items-center gap-2">
            <Switch
              aria-label="順不同"
              isSelected={unordered && unorderedSelectable}
              isDisabled={!unorderedSelectable}
              onChange={setUnordered}
            />
            <span className="text-xs">順不同</span>
            {!unorderedSelectable && (
              <span className="text-xs text-muted-foreground">
                （全部の行の選択肢の記号が同じときだけ選べます）
              </span>
            )}
          </div>
        )}
      </div>

      {isFullCredit && (
        <p className="text-xs text-muted-foreground">
          完答: 全部の行が合ったときだけ配点が入ります。1行でも違えば0点です。
        </p>
      )}

      <Button
        size="sm"
        onPress={handleSave}
        isDisabled={saving || rows.length === 0}
        className="h-7"
      >
        {saving ? "保存中..." : "保存"}
      </Button>
    </div>
  )
}

interface OmrRowFieldsProps {
  row: OmrRowDraft
  /** 行が2つ以上のときだけ、行の名前・並べ替え・削除を出す */
  showRowControls: boolean
  isFirst: boolean
  isLast: boolean
  onChange: (next: (row: OmrRowDraft) => OmrRowDraft) => void
  onMove: (direction: -1 | 1) => void
  onRemove: () => void
}

/**
 * マーク欄の1行。正答は用紙と同じ丸いバブルを押して塗る。記号はプリセットから選び、
 * 「カスタム」のときだけコンマ区切りで入力する（解答用紙作成のマーク欄と同じ選び方）
 */
function OmrRowFields({
  row,
  showRowControls,
  isFirst,
  isLast,
  onChange,
  onMove,
  onRemove,
}: OmrRowFieldsProps) {
  const detectedPresetValue = detectChoiceLabelPreset(row.choiceLabels)
  // プリセットどおりの記号から「カスタム」へ切り替えたことは、記号からは読み取れないので持つ
  const [forceCustom, setForceCustom] = useState(
    () => detectedPresetValue === "custom"
  )
  const isCustom = forceCustom || detectedPresetValue === "custom"
  const [customInput, setCustomInput] = useState(() =>
    row.choiceLabels.join(",")
  )

  return (
    <div className="space-y-2 rounded border bg-background/60 p-2">
      <div className="flex flex-wrap items-center gap-3">
        {showRowControls && (
          <Input
            aria-label="行の名前"
            value={row.label}
            placeholder="ア"
            onChange={(e) => {
              const label = e.target.value
              onChange((current) => ({ ...current, label }))
            }}
            className="h-8 w-14 text-center"
          />
        )}
        <div
          role="group"
          aria-label="正答"
          className="flex flex-wrap items-center gap-1.5"
        >
          {row.choiceLabels.map((choiceLabel, choiceIndex) => (
            <Toggle
              key={choiceIndex}
              aria-label={`選択肢「${choiceLabel}」を正答にする`}
              isSelected={row.correctIndices.has(choiceIndex)}
              onChange={(isCorrect) => {
                onChange((current) => {
                  const correctIndices = new Set(current.correctIndices)
                  if (isCorrect) correctIndices.add(choiceIndex)
                  else correctIndices.delete(choiceIndex)
                  return { ...current, correctIndices }
                })
              }}
              className="h-9 w-6 min-w-6 rounded-[50%] border-2 border-foreground/50 px-0 text-sm hover:border-foreground aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:text-background aria-pressed:hover:bg-foreground/85 aria-pressed:hover:text-background"
            >
              {choiceLabel}
            </Toggle>
          ))}
        </div>
        {showRowControls && (
          <div className="ml-auto flex items-center">
            <Button
              variant="ghost"
              size="sm"
              aria-label="行を上へ"
              isDisabled={isFirst}
              onPress={() => onMove(-1)}
              className="h-7 w-7 p-0"
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              aria-label="行を下へ"
              isDisabled={isLast}
              onPress={() => onMove(1)}
              className="h-7 w-7 p-0"
            >
              <ArrowDown className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              aria-label="行を消す"
              onPress={onRemove}
              className="h-7 w-7 p-0 text-destructive hover:text-destructive"
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
        <div className="flex items-center gap-1.5">
          <span>記号</span>
          <Select
            aria-label="選択肢の記号"
            value={isCustom ? "custom" : detectedPresetValue}
            onChange={(presetValue) => {
              if (presetValue === "custom") {
                setForceCustom(true)
                setCustomInput(row.choiceLabels.join(","))
                return
              }
              if (typeof presetValue !== "string") return
              setForceCustom(false)
              onChange((current) => withChoiceLabelPreset(current, presetValue))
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
          {isCustom && (
            <Input
              aria-label="選択肢の記号（コンマ区切り）"
              value={customInput}
              placeholder="例: +,-,±"
              onChange={(e) => {
                const input = e.target.value
                setCustomInput(input)
                onChange((current) =>
                  withCustomChoiceLabels(
                    current,
                    parseCustomChoiceLabels(input)
                  )
                )
              }}
              className="h-7 w-40 text-xs"
            />
          )}
        </div>
        {!isCustom && (
          <div className="flex items-center gap-1.5">
            <span>選択肢数</span>
            <Input
              type="number"
              aria-label="選択肢数"
              min={MIN_OMR_CHOICES}
              max={MAX_OMR_CHOICES}
              value={row.numChoices}
              onChange={(e) => {
                const requested = Number(e.target.value)
                onChange((current) => withNumChoices(current, requested))
              }}
              className="h-7 w-16 text-xs"
            />
          </div>
        )}
        <div className="flex items-center gap-1.5">
          <span>並び</span>
          <Select
            value={row.choiceLayout}
            onChange={(selectedKey) => {
              if (selectedKey === "horizontal" || selectedKey === "vertical") {
                onChange((current) => ({
                  ...current,
                  choiceLayout: selectedKey,
                }))
              }
            }}
            aria-label="選択肢の並び"
          >
            <SelectTrigger className="h-7 w-24 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem id="horizontal">横並び</SelectItem>
              <SelectItem id="vertical">縦並び</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
    </div>
  )
}
