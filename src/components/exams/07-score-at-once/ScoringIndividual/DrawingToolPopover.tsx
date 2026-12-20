"use client"

import type { LucideIcon } from "lucide-react"
import type React from "react"
import { useEffect, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { Popover } from "@/components/ui/popover"
import { formatKeyForDisplay } from "@/lib/shortcutCatalog"

import { PaletteTooltip } from "./PaletteTooltip"
import type { CanvasTool } from "./types"

interface DrawingToolPopoverProps {
  /** このボタンが受け持つ描画ツール */
  tool: CanvasTool
  currentTool: CanvasTool
  onToolChange: (tool: CanvasTool) => void
  icon: LucideIcon
  /** ボタンの名前（aria-label）と Tooltip に出すツール名 */
  tooltipLabel: string
  /** Tooltip に出す使い方の補足 */
  tooltipNote: string
  /** Popover 見出し（ツール選択中） */
  toolHeading: string
  /** Popover 見出し（このタイプの要素を選択中） */
  selectedHeading: string
  /** アクティブ時のボタン背景・枠の色 */
  activeColor: string
  hasSelectedElement?: boolean // このタイプの要素が選択されているか
  hasOtherTypeSelected?: boolean // 他のタイプの要素が選択されているか
  onClearSelection?: () => void
  shortcutKey?: string
  /** Popover 内の設定コントロール（見出しの下に並ぶ） */
  children: React.ReactNode
}

/**
 * 描画ツールパレットの「ツール選択ボタン＋設定 Popover」の共通の殻
 *
 * 1回目のクリックでツールを選び、選択中のツール（またはこのタイプの要素を
 * 選択中）でもう一度クリックすると設定 Popover を開閉する
 */
export function DrawingToolPopover({
  tool,
  currentTool,
  onToolChange,
  icon: ToolIcon,
  tooltipLabel,
  tooltipNote,
  toolHeading,
  selectedHeading,
  activeColor,
  hasSelectedElement = false,
  hasOtherTypeSelected = false,
  onClearSelection,
  shortcutKey,
  children,
}: DrawingToolPopoverProps) {
  const [isOpen, setIsOpen] = useState(false)
  /** Popover の位置の基準（ボタンの押下はツールの選択も兼ねるので、PopoverTrigger に開閉を任せない） */
  const buttonRef = useRef<HTMLButtonElement>(null)
  /** 小窓の中身。外を押したかを、小窓の箱（中身を囲む要素）で見分ける */
  const contentRef = useRef<HTMLDivElement>(null)

  // 小窓は画面を止めない（isNonModal）。開いたまま答案を押せば、その押下で描ける。
  // react-aria の非モーダルの小窓は外を押しても閉じないので、外の押下で閉じるのはここで聞く
  // （押下は止めないので答案へ届く）。ボタンの押下はボタン自身が開閉を決める
  useEffect(() => {
    if (!isOpen) return
    const closeOnPointerDownOutside = (event: PointerEvent) => {
      if (!(event.target instanceof Node)) return
      if (buttonRef.current?.contains(event.target)) return
      const popoverElement =
        contentRef.current?.closest("[data-slot='popover-content']") ??
        contentRef.current
      if (popoverElement?.contains(event.target)) return
      setIsOpen(false)
    }
    document.addEventListener("pointerdown", closeOnPointerDownOutside, true)
    return () =>
      document.removeEventListener(
        "pointerdown",
        closeOnPointerDownOutside,
        true
      )
  }, [isOpen])

  // 押下はキャンバスのクリックハンドラに伝播しない（React Aria の press は既定で伝播を止める）
  const handlePress = () => {
    // このタイプの要素が選択されていない場合のみ選択を解除
    if (!hasSelectedElement && hasOtherTypeSelected && onClearSelection) {
      onClearSelection()
    }

    if (hasSelectedElement) {
      // このタイプの要素を選択中の場合はポップオーバーを開く
      setIsOpen(!isOpen)
    } else if (currentTool === tool) {
      // 既に選択されている場合はPopoverをトグル
      setIsOpen(!isOpen)
    } else {
      // 違うツールの場合はツールを選択
      onToolChange(tool)
      setIsOpen(false)
    }
  }

  // ボタンがアクティブ状態かどうか（ツール選択中 または このタイプの要素を選択中）
  const isActive = currentTool === tool || hasSelectedElement

  return (
    <>
      <PaletteTooltip
        label={tooltipLabel}
        note={tooltipNote}
        shortcutKey={shortcutKey && formatKeyForDisplay(shortcutKey)}
        open={isOpen ? false : undefined}
      >
        <Button
          ref={buttonRef}
          size="sm"
          variant={isActive ? "default" : "ghost"}
          aria-label={tooltipLabel}
          onPress={handlePress}
          onPointerDown={(e) => e.stopPropagation()}
          style={{
            backgroundColor: isActive ? activeColor : undefined,
            borderColor: isActive ? activeColor : undefined,
          }}
        >
          <ToolIcon
            className="h-4 w-4"
            style={{ color: isActive ? "white" : undefined }}
          />
        </Button>
      </PaletteTooltip>
      <Popover
        triggerRef={buttonRef}
        isOpen={isOpen}
        onOpenChange={setIsOpen}
        isNonModal
        placement="right"
        className="w-64"
      >
        <div ref={contentRef} className="space-y-3">
          <h4 className="text-sm font-medium">
            {hasSelectedElement ? selectedHeading : toolHeading}
          </h4>
          {children}
        </div>
      </Popover>
    </>
  )
}
