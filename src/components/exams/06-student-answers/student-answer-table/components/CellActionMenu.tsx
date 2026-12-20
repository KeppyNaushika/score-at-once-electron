"use client"

import { Ellipsis } from "lucide-react"
import type React from "react"

import { TooltipTriggerIgnoringRestoredFocus } from "@/components/common/TooltipTriggerIgnoringRestoredFocus"
import { Button } from "@/components/ui/button"
import {
  ContextMenu,
  ContextMenuItem,
  ContextMenuSeparator,
} from "@/components/ui/context-menu"
import {
  DropdownMenu,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Tooltip } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

/** マス・見出しの操作の1項目。右クリックのメニューと「…」のボタンのメニューで同じものを出す */
export interface CellMenuAction {
  id: string
  icon: React.ReactNode
  label: string
  onAction: () => void
  variant?: "default" | "destructive"
  /** この項目の前に区切り線を引く */
  isSeparatedBefore?: boolean
}

/** 右クリックで開くメニュー（ContextMenuTrigger の中に置く） */
export function CellActionContextMenu({
  actions,
}: {
  actions: CellMenuAction[]
}) {
  return (
    // 幅はマスの幅（--trigger-width）に合わせず、項目の文字に合わせる。狭いマスで
    // 「答案画像を無効化」などが折り返さないように（「…」のメニューと同じ）
    <ContextMenu className="w-auto">
      {actions.map((action) => (
        <CellActionContextMenuItem key={action.id} action={action} />
      ))}
    </ContextMenu>
  )
}

function CellActionContextMenuItem({ action }: { action: CellMenuAction }) {
  return (
    <>
      {action.isSeparatedBefore && <ContextMenuSeparator />}
      <ContextMenuItem
        id={action.id}
        textValue={action.label}
        variant={action.variant}
        onAction={action.onAction}
      >
        {action.icon}
        {action.label}
      </ContextMenuItem>
    </>
  )
}

/**
 * 右クリックのメニューと同じ項目を、押して開く「…」のボタン。右クリックを知らなくても、
 * タッチでもキーボードでも開けるようにする。
 * react-aria の押下は pointerdown の伝わりを止めるので、dnd-kit の掴む要素の中に置いても
 * 押してドラッグが始まることはないが、掴む要素とは兄弟に置くのを基本にする
 */
export function CellActionMenuButton({
  label,
  actions,
  className,
}: {
  /** ボタンの名前（何の操作か。ツールチップにも同じ文を出す） */
  label: string
  actions: CellMenuAction[]
  className?: string
}) {
  return (
    <DropdownMenuTrigger>
      <TooltipTriggerIgnoringRestoredFocus>
        <Button
          variant="ghost"
          size="icon-xs"
          className={cn("text-gray-500", className)}
          aria-label={label}
        >
          <Ellipsis />
        </Button>
        <Tooltip>{label}</Tooltip>
      </TooltipTriggerIgnoringRestoredFocus>
      <DropdownMenu placement="bottom end" className="w-auto">
        {actions.map((action) => (
          <CellActionDropdownMenuItem key={action.id} action={action} />
        ))}
      </DropdownMenu>
    </DropdownMenuTrigger>
  )
}

function CellActionDropdownMenuItem({ action }: { action: CellMenuAction }) {
  return (
    <>
      {action.isSeparatedBefore && <DropdownMenuSeparator />}
      <DropdownMenuItem
        id={action.id}
        textValue={action.label}
        variant={action.variant}
        onAction={action.onAction}
      >
        {action.icon}
        {action.label}
      </DropdownMenuItem>
    </>
  )
}
