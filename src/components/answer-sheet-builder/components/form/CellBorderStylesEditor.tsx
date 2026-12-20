"use client"

import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type {
  BorderStyles,
  CellBorderStyle,
} from "@/types/answerSheetDefinition.types"
import { isCellBorderStyle } from "@/types/answerSheetDefinition.types"

/** 「指定しない」を表す選択肢の id（DB には null で入る） */
const DEFAULT_OPTION_ID = "default"

const STYLE_OPTIONS: { id: CellBorderStyle; label: string }[] = [
  { id: "solid", label: "実線" },
  { id: "dashed", label: "破線" },
  { id: "dotted", label: "点線" },
  { id: "none", label: "なし" },
]

const SIDES = [
  ["top", "上"],
  ["bottom", "下"],
  ["left", "左"],
  ["right", "右"],
] as const

interface CellBorderStylesEditorProps {
  borderStyles: BorderStyles | undefined
  /** 4辺とも「用紙設定どおり」に戻したときは `undefined` */
  onChange: (borderStyles: BorderStyles | undefined) => void
}

/**
 * 解答欄の辺ごとの罫線の指定。
 *
 * 「用紙設定どおり」の辺は用紙設定の罫線のまま。ほかを選ぶと、この欄の辺に重なる部分だけ
 * 線種を変える（「なし」は消す）。隣の欄と共有する辺は、隣の欄から見ても同じ線になる。
 */
export function CellBorderStylesEditor({
  borderStyles,
  onChange,
}: CellBorderStylesEditorProps) {
  const updateSide = (side: keyof BorderStyles, key: string) => {
    const nextBorderStyles: BorderStyles = { ...borderStyles }
    if (isCellBorderStyle(key)) {
      nextBorderStyles[side] = key
    } else {
      delete nextBorderStyles[side]
    }
    onChange(
      Object.keys(nextBorderStyles).length > 0 ? nextBorderStyles : undefined
    )
  }

  return (
    <div className="space-y-1">
      <Label className="text-xs">罫線（この欄の辺）</Label>
      <div className="grid grid-cols-4 gap-2">
        {SIDES.map(([side, sideLabel]) => (
          <div key={side}>
            <span className="text-[10px] text-muted-foreground">
              {sideLabel}
            </span>
            <Select
              aria-label={`罫線（${sideLabel}）`}
              value={borderStyles?.[side] ?? DEFAULT_OPTION_ID}
              onChange={(key) => updateSide(side, String(key))}
            >
              <SelectTrigger className="h-7 w-full text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem id={DEFAULT_OPTION_ID}>用紙設定どおり</SelectItem>
                {STYLE_OPTIONS.map((option) => (
                  <SelectItem key={option.id} id={option.id}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ))}
      </div>
    </div>
  )
}
