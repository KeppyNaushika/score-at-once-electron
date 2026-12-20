"use client"

import type React from "react"

import { TooltipTriggerIgnoringRestoredFocus } from "@/components/common/TooltipTriggerIgnoringRestoredFocus"
import { Kbd } from "@/components/ui/kbd"
import { Tooltip } from "@/components/ui/tooltip"

/** 表示までの待ち時間（ms）。パレットは答案の上に浮いているので、通りすがりのホバーでは出さない */
const PALETTE_TOOLTIP_DELAY = 300

interface PaletteTooltipProps {
  /** ツールの名前（1行目に太字で出す） */
  label: string
  /**
   * 使い方の補足（名前の下に小さく出す）。ツールチップはタッチでは開かないので、
   * 同じ補足は使い方ガイド（07 の「答案に注釈を書く」）にも載せる
   */
  note?: string
  /** 割り当てたキー（無ければキーの行を出さない） */
  shortcutKey?: string
  /**
   * 開閉を外から決める（省略時は React Aria 任せ）。
   * 設定 Popover を兼ねるボタンでは、Popover を開いている間だけ false を渡して隠す
   */
  open?: boolean
  /** Tooltip を付けるボタン */
  children: React.ReactElement
}

/**
 * 描画ツールパレットのボタンに付ける Tooltip（右に出す）
 */
export function PaletteTooltip({
  label,
  note,
  shortcutKey,
  open,
  children,
}: PaletteTooltipProps) {
  return (
    <TooltipTriggerIgnoringRestoredFocus
      delay={PALETTE_TOOLTIP_DELAY}
      isOpen={open}
    >
      {children}
      <Tooltip placement="right" offset={5}>
        <div className="text-center">
          <div className="font-medium">{label}</div>
          {note && <div className="text-xs opacity-70">{note}</div>}
          {shortcutKey && (
            <div className="mt-1 text-xs opacity-70">
              キー: <Kbd>{shortcutKey}</Kbd>
            </div>
          )}
        </div>
      </Tooltip>
    </TooltipTriggerIgnoringRestoredFocus>
  )
}
