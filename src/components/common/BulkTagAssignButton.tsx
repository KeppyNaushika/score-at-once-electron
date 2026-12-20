"use client"

import { Tag } from "lucide-react"
import type { RefObject } from "react"
import { useState } from "react"

import type { ToolbarAction } from "@/components/common/OverflowToolbar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Popover, PopoverTrigger } from "@/components/ui/popover"
import { useDialogAutoFocus } from "@/hooks/useDialogAutoFocus"
import { matchesSearchTerm } from "@/lib/searchText"

interface BulkTagAssignPanelProps {
  /** 選択中の件数（0 のときは呼び出し側で非表示にする想定） */
  selectedCount: number
  /** 既存タグの候補一覧 */
  allTags: { id: string; name: string }[]
  /** タグ名を受け取り、選択中アイテムへ付与する（新規作成含む） */
  onAssign: (tagName: string) => Promise<void>
}

/**
 * 選択中アイテムへタグを一括付与する中身（入力欄と既存タグの一覧）。
 *
 * ボタン（popover）と別に中身だけを出せるのは、ヘッダーの並びが溢れたとき
 * `OverflowToolbar` の「…」の中へそのまま置くため（popover の入れ子を作らない）。
 */
function BulkTagAssignPanel({
  selectedCount,
  allTags,
  onAssign,
  inputRef,
  onAssigned,
}: BulkTagAssignPanelProps & {
  /**
   * 入力欄への参照。popover で開くときは開いた側が `useDialogAutoFocus` の ref を
   * 渡す（フォーカスの当て直しは開閉を知っている側にしか書けない）
   */
  inputRef?: RefObject<HTMLInputElement | null>
  /** 付与し終えたことを外へ伝える（ボタンの姿は popover を閉じる） */
  onAssigned?: () => void
}) {
  const [tagInput, setTagInput] = useState("")
  const [isAssigning, setIsAssigning] = useState(false)

  const handleAssign = async (tagName: string) => {
    // onAssign は選択中の全件へ付与するため、Enter 連打や連続クリックで
    // 二重に走らせると付与が二巡し、選択解除後の空振りと重複エラーになる。
    if (!tagName.trim() || isAssigning) return
    setIsAssigning(true)
    try {
      await onAssign(tagName.trim())
    } finally {
      setIsAssigning(false)
    }
    setTagInput("")
    onAssigned?.()
  }

  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">
        選択中の{selectedCount}件にタグを付ける
      </p>
      <Input
        ref={inputRef}
        value={tagInput}
        onChange={(event) => setTagInput(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) {
            event.preventDefault()
            void handleAssign(tagInput)
          }
        }}
        placeholder="タグ名を入力してEnter"
        aria-label="付けるタグ名"
        className="h-8 text-sm"
      />
      {allTags.length > 0 && (
        <div className="max-h-28 overflow-y-auto">
          {allTags
            .filter((tag) => matchesSearchTerm(tagInput, [tag.name]))
            .map((tag) => (
              <Button
                key={tag.id}
                variant="ghost"
                className="flex h-auto w-full justify-start gap-2 rounded border-0 px-2 py-1 text-left text-sm font-normal whitespace-normal hover:bg-accent"
                onPress={() => void handleAssign(tag.name)}
              >
                <Tag className="size-3 opacity-50" />
                {tag.name}
              </Button>
            ))}
        </div>
      )}
    </div>
  )
}

/**
 * 選択中アイテムへタグを一括付与するボタン＋Popover。
 * タグ名の直接入力（Enter で新規作成込み）と既存タグからの選択に対応する。
 */
function BulkTagAssignButton(props: BulkTagAssignPanelProps) {
  const [open, setOpen] = useState(false)
  const { inputRef } = useDialogAutoFocus(open)

  return (
    <PopoverTrigger isOpen={open} onOpenChange={setOpen}>
      <Button variant="outline" size="sm" className="rounded-lg">
        <Tag className="mr-2 h-4 w-4" />
        タグを付ける
      </Button>
      <Popover className="w-64 p-3" placement="bottom start">
        <BulkTagAssignPanel
          {...props}
          inputRef={inputRef}
          onAssigned={() => setOpen(false)}
        />
      </Popover>
    </PopoverTrigger>
  )
}

/**
 * 一覧ヘッダーに並べる「タグを一括追加」。並びではボタン＋popover、「…」の中では
 * popover を入れ子にせず中身をその場に開く（`ToolbarAction` の2つの姿）。
 */
export function bulkTagToolbarAction({
  priority,
  ...panelProps
}: BulkTagAssignPanelProps & { priority: number }): ToolbarAction {
  return {
    id: "bulk-tag",
    priority,
    node: <BulkTagAssignButton {...panelProps} />,
    collapsedNode: <BulkTagAssignPanel {...panelProps} />,
  }
}
