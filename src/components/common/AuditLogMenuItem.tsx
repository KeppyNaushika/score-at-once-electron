"use client"

import { RotateCcwClock } from "lucide-react"

import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { auditLogsHrefOfScope } from "@/lib/auditLogFilterQuery"

/**
 * 詳細ページの見出し右のドロップダウンに置く「操作履歴」。
 * その作業領域（試験・成績算出・資料・解答用紙定義・学級）で絞り込んだ一覧へ飛ぶ。
 * 書きかけの確認は `AriaRouterProvider` が `href` の移動に挟む。
 */
export function AuditLogMenuItem({
  scopeId,
  scopeLabel,
}: {
  scopeId: string
  /** 絞り込みの chip に出す名前 */
  scopeLabel: string | null
}) {
  return (
    <DropdownMenuItem
      href={auditLogsHrefOfScope(scopeId, scopeLabel)}
      textValue="操作履歴"
    >
      <RotateCcwClock />
      操作履歴
    </DropdownMenuItem>
  )
}
