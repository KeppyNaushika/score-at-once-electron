"use client"

import { ArrowDown, ArrowUp, Plus, Trash } from "lucide-react"

import { TooltipButton } from "@/components/common/TooltipButton"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { CROP_REGION_AREA_TYPE_LABELS } from "@/lib/cropRegionAreaTypeLabels"
import type {
  AsbHeaderFieldAttributes,
  HeaderFieldDefinition,
  HeaderFieldType,
} from "@/types/answerSheetDefinition.types"

import { HEADER_FIELD_PRESETS } from "../../constants"
import { movedIds } from "../../reorderIds"
import { SliderWithInput } from "./SliderWithInput"

interface HeaderFieldEditorProps {
  fields: HeaderFieldDefinition[]
  onAdd: (defaults?: Partial<HeaderFieldDefinition>) => void
  onUpdate: (
    headerFieldId: string,
    data: Partial<AsbHeaderFieldAttributes>
  ) => void
  onDelete: (headerFieldId: string) => void
  onReorder: (orderedIds: string[]) => void
  /** 縦書きレイアウトか（幅/高さラベルの表示を入れ替える） */
  vertical?: boolean
}

const TYPE_LABELS: Record<HeaderFieldType, string> = {
  field: "記入欄",
  hfill: "可変スペース",
  label: "ラベル",
}

const LINKED_REGION_LABELS: Record<string, string> = {
  none: "なし",
  TOTAL_SCORE: CROP_REGION_AREA_TYPE_LABELS.TOTAL_SCORE,
  SUBTOTAL_SCORE: CROP_REGION_AREA_TYPE_LABELS.SUBTOTAL_SCORE,
  STUDENT_NAME: CROP_REGION_AREA_TYPE_LABELS.STUDENT_NAME,
  STUDENT_ID: CROP_REGION_AREA_TYPE_LABELS.STUDENT_ID,
}

export function HeaderFieldEditor({
  fields,
  onAdd,
  onUpdate,
  onDelete,
  onReorder,
  vertical = false,
}: HeaderFieldEditorProps) {
  // 縦書きでは見た目の幅/高さが入れ替わるためラベルだけ入れ替える（内部値は不変）
  const widthLabel = vertical ? "高さ" : "幅"
  const heightLabel = vertical ? "幅" : "高さ"
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <Label className="text-xs font-semibold">ヘッダー記入欄</Label>
        <DropdownMenuTrigger>
          <Button variant="outline" size="sm" className="h-7 text-xs">
            <Plus className="mr-1 h-3 w-3" />
            追加
          </Button>
          <DropdownMenu>
            {HEADER_FIELD_PRESETS.map((preset) => (
              <DropdownMenuItem
                key={preset.label}
                onAction={() => onAdd(preset.defaults)}
              >
                {preset.label}
              </DropdownMenuItem>
            ))}
            <DropdownMenuItem onAction={() => onAdd()}>
              カスタム
            </DropdownMenuItem>
          </DropdownMenu>
        </DropdownMenuTrigger>
      </div>

      {fields.length === 0 && (
        <p className="text-xs text-muted-foreground">
          フィールドがありません。追加ボタンからプリセットを選択できます。
        </p>
      )}

      {fields.map((field, index) => {
        const fieldType = field.type ?? "field"
        return (
          <div key={field.id} className="space-y-2 rounded border p-2">
            <div className="flex items-center gap-1">
              {/* hfill はラベル不要なのでタイプ表示のみ */}
              {fieldType === "hfill" ? (
                <span className="flex-1 text-xs text-muted-foreground italic">
                  可変スペース
                </span>
              ) : (
                <Input
                  value={field.label}
                  onChange={(e) =>
                    onUpdate(field.id, { label: e.target.value })
                  }
                  className="h-7 flex-1 text-xs"
                  placeholder="ラベル"
                />
              )}
              <TooltipButton
                label="上へ移動"

                variant="ghost"
                size="icon"
                className="h-6 w-6"
                onPress={() => onReorder(movedIds(fields, index, index - 1))}
                isDisabled={index === 0}
              >
                <ArrowUp className="h-3 w-3" />
              </TooltipButton>
              <TooltipButton
                label="下へ移動"

                variant="ghost"
                size="icon"
                className="h-6 w-6"
                onPress={() => onReorder(movedIds(fields, index, index + 1))}
                isDisabled={index === fields.length - 1}
              >
                <ArrowDown className="h-3 w-3" />
              </TooltipButton>
              <TooltipButton
                label="フィールドを削除"

                variant="ghost"
                size="icon"
                className="h-6 w-6 text-destructive"
                onPress={() => onDelete(field.id)}
              >
                <Trash className="h-3 w-3" />
              </TooltipButton>
            </div>

            {/* タイプ切替 */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-[10px]">タイプ</Label>
                <Select
                  aria-label="タイプ"
                  value={fieldType}
                  onChange={(key) => {
                    if (key === "field" || key === "hfill" || key === "label") {
                      onUpdate(field.id, { type: key })
                    }
                  }}
                >
                  <SelectTrigger className="h-7 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(TYPE_LABELS).map(([value, label]) => (
                      <SelectItem key={value} id={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* label タイプ: フォントサイズ */}
              {fieldType === "label" && (
                <SliderWithInput
                  label="文字サイズ"
                  value={field.fontSize ?? 5}
                  min={2}
                  max={15}
                  step={0.5}
                  onChange={(v) => onUpdate(field.id, { fontSize: v })}
                />
              )}
            </div>

            {/* field / label: 幅・高さ（縦書き時はラベルのみ入れ替え） */}
            {fieldType !== "hfill" && (
              <div className="grid grid-cols-2 gap-2">
                <SliderWithInput
                  label={widthLabel}
                  value={field.widthMm}
                  min={10}
                  max={200}
                  step={1}
                  inputMin={-10000}
                  inputMax={10000}
                  onChange={(v) => onUpdate(field.id, { widthMm: v })}
                />
                <SliderWithInput
                  label={heightLabel}
                  value={field.heightMm}
                  min={4}
                  max={20}
                  step={1}
                  onChange={(v) => onUpdate(field.id, { heightMm: v })}
                />
              </div>
            )}

            {/* field タイプのみ: マス数・罫線・採点領域連携 */}
            {fieldType === "field" && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label className="text-[10px]">マス数</Label>
                    <Input
                      type="number"
                      value={field.gridCount}
                      onChange={(e) =>
                        onUpdate(field.id, {
                          gridCount: Math.max(0, parseInt(e.target.value) || 0),
                        })
                      }
                      className="h-7 text-xs"
                      min={0}
                      max={20}
                    />
                  </div>
                  <div>
                    <Label className="text-[10px]">罫線</Label>
                    <Select
                      aria-label="罫線"
                      value={field.lineStyle}
                      onChange={(key) => {
                        if (
                          key === "solid" ||
                          key === "dashed" ||
                          key === "dotted"
                        ) {
                          onUpdate(field.id, { lineStyle: key })
                        }
                      }}
                    >
                      <SelectTrigger className="h-7 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem id="solid">実線</SelectItem>
                        <SelectItem id="dashed">破線</SelectItem>
                        <SelectItem id="dotted">点線</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div>
                  <Label className="text-[10px]">採点領域連携</Label>
                  <Select
                    aria-label="採点領域連携"
                    value={field.linkedRegionType ?? "none"}
                    onChange={(key) => {
                      if (key === "none") {
                        onUpdate(field.id, { linkedRegionType: undefined })
                      } else if (
                        key === "TOTAL_SCORE" ||
                        key === "SUBTOTAL_SCORE" ||
                        key === "STUDENT_NAME" ||
                        key === "STUDENT_ID"
                      ) {
                        onUpdate(field.id, { linkedRegionType: key })
                      }
                    }}
                  >
                    <SelectTrigger className="h-7 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(LINKED_REGION_LABELS).map(
                        ([value, label]) => (
                          <SelectItem key={value} id={value}>
                            {label}
                          </SelectItem>
                        )
                      )}
                    </SelectContent>
                  </Select>
                </div>
              </>
            )}
          </div>
        )
      })}
    </div>
  )
}
