"use client"

import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"

import { COLOR_NAMES, COLOR_PALETTE } from "./constants/drawingConstants"

interface ColorPaletteGridProps {
  /** 見出し（「色」「テキスト色」など） */
  label: string
  selectedColor: string
  onColorChange: (color: string) => void
}

/**
 * 描画ツール設定 Popover の色選択（COLOR_PALETTE を8列で並べる）
 */
export function ColorPaletteGrid({
  label,
  selectedColor,
  onColorChange,
}: ColorPaletteGridProps) {
  return (
    <div>
      <Label className="text-xs">{label}</Label>
      <div className="mt-1 grid grid-cols-8 gap-1">
        {COLOR_PALETTE.map((color) => (
          // 押下はキャンバスへ伝わらない（React Aria の press は既定で伝わりを止める）。
          // 押し始め（pointerdown）は答案の描画が拾うので、ここで止める
          <Button
            key={color}
            variant="outline"
            size="icon"
            aria-label={`${label} ${COLOR_NAMES[color]}`}
            aria-pressed={selectedColor === color}
            onPress={() => onColorChange(color)}
            onPointerDown={(e) => e.stopPropagation()}
            className={cn(
              "size-5 min-w-0 rounded border p-0 transition-transform hover:scale-110",
              selectedColor === color
                ? "border-2 border-gray-800"
                : "border-gray-300"
            )}
            style={{ backgroundColor: color }}
          />
        ))}
      </div>
    </div>
  )
}
