"use client"

import {
  Copy,
  Ellipsis,
  FileArchive,
  SquarePen,
  Trash,
  UserRoundCog,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import type { ASBDefinitionListItem } from "@/types/answerSheetBuilder.types"

interface DefinitionRowMenuProps {
  definition: ASBDefinitionListItem
  /** 自分が担当か。編集・担当の受け渡し・削除は担当者だけに出す */
  isOwner: boolean
  onEdit: () => void
  onDuplicate: () => void
  /** 「.sao 書き出し」を押したとき（統合アーカイブの書き出しをこの1件から始める） */
  onUnifiedExport: () => void
  onTransfer: () => void
  onDelete: () => void
}

/** 解答用紙一覧の行の「…」メニュー */
export function DefinitionRowMenu({
  definition,
  isOwner,
  onEdit,
  onDuplicate,
  onUnifiedExport,
  onTransfer,
  onDelete,
}: DefinitionRowMenuProps) {
  return (
    <DropdownMenuTrigger>
      <Button
        variant="ghost"
        size="icon"
        className="h-8 w-8"
        aria-label={`${definition.name}の操作`}
      >
        <Ellipsis className="h-4 w-4" />
      </Button>
      <DropdownMenu placement="bottom end">
        {isOwner && (
          <DropdownMenuItem textValue="編集" onAction={onEdit}>
            <SquarePen />
            編集
          </DropdownMenuItem>
        )}
        <DropdownMenuItem textValue="複製" onAction={onDuplicate}>
          <Copy />
          複製
        </DropdownMenuItem>
        <DropdownMenuItem textValue=".sao 書き出し" onAction={onUnifiedExport}>
          <FileArchive />
          .sao 書き出し
        </DropdownMenuItem>
        {isOwner && (
          <>
            <DropdownMenuItem textValue="担当を渡す" onAction={onTransfer}>
              <UserRoundCog />
              担当を渡す
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              textValue="削除"
              onAction={onDelete}
            >
              <Trash />
              削除
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenu>
    </DropdownMenuTrigger>
  )
}
