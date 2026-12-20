import { Ellipsis, FileArchive, Trash } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import type { CourseworkSummary } from "@/types/coursework.types"

interface CourseworkRowMenuProps {
  coursework: CourseworkSummary
  /** 「.sao 書き出し」を押したとき（統合アーカイブの書き出しをこの1件から始める） */
  onUnifiedExport: () => void
  /** 押しただけでは消さない。確認を開く */
  onRequestDelete: () => void
}

/** 資料一覧の行末の「…」 */
export function CourseworkRowMenu({
  coursework,
  onUnifiedExport,
  onRequestDelete,
}: CourseworkRowMenuProps) {
  return (
    <DropdownMenuTrigger>
      <Button
        variant="ghost"
        size="icon"
        className="h-8 w-8"
        aria-label={`${coursework.name}の操作`}
      >
        <Ellipsis className="h-4 w-4" />
      </Button>
      <DropdownMenu placement="bottom end">
        <DropdownMenuItem textValue=".sao 書き出し" onAction={onUnifiedExport}>
          <FileArchive />
          .sao 書き出し
        </DropdownMenuItem>
        <DropdownMenuItem
          variant="destructive"
          textValue="削除"
          onAction={onRequestDelete}
        >
          <Trash />
          削除
        </DropdownMenuItem>
      </DropdownMenu>
    </DropdownMenuTrigger>
  )
}
