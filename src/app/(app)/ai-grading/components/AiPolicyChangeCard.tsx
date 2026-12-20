"use client"

import { Check, Minus, Plus } from "lucide-react"

import { Button } from "@/components/ui/button"

import type { PolicyRevisionChange } from "../utils/policyRevisionDiff"

interface AiPolicyChangeCardProps {
  changes: readonly PolicyRevisionChange[]
  state: "open" | "applied" | "dismissed" | "stale"
  isApplying: boolean
  onApply: () => void
  onDismiss: () => void
}

/** AI の案の、方針の一覧への変更（追加＝緑、削除＝赤の取り消し線、編集＝前を取り消し線で後を並べる） */
export function AiPolicyChangeCard({
  changes,
  state,
  isApplying,
  onApply,
  onDismiss,
}: AiPolicyChangeCardProps) {
  return (
    <div
      className={`mt-2 space-y-1 rounded-lg border bg-background p-2 text-sm ${state === "open" ? "" : "opacity-60"}`}
      data-testid="ai-policy-change-card"
    >
      <ul className="space-y-1">
        {changes.map((change) => (
          <li
            key={
              change.kind === "added"
                ? `added-${change.after}`
                : change.policyId
            }
            className="flex items-start gap-2"
          >
            {change.kind === "added" && (
              <>
                <Plus
                  className="mt-0.5 size-4 shrink-0 text-emerald-600"
                  aria-label="メモリを追加"
                />
                <span>{change.after}</span>
              </>
            )}
            {change.kind === "removed" && (
              <>
                <Minus
                  className="mt-0.5 size-4 shrink-0 text-red-600"
                  aria-label="メモリを削除"
                />
                <span className="text-muted-foreground line-through">
                  {change.before}
                </span>
              </>
            )}
            {change.kind === "changed" && (
              <>
                <span
                  className="mt-0.5 size-4 shrink-0"
                  aria-label="メモリを編集"
                />
                <span>
                  <span className="block text-muted-foreground line-through">
                    {change.before}
                  </span>
                  <span className="block">{change.after}</span>
                </span>
              </>
            )}
          </li>
        ))}
      </ul>
      {state === "open" && (
        <div className="flex justify-end gap-1 pt-1">
          <Button size="sm" variant="ghost" onPress={onDismiss}>
            適用しない
          </Button>
          <Button size="sm" isDisabled={isApplying} onPress={onApply}>
            適用する
          </Button>
        </div>
      )}
      {state === "applied" && (
        <p className="flex items-center justify-end gap-1 text-xs text-muted-foreground">
          <Check className="size-3" />
          適用済み
        </p>
      )}
    </div>
  )
}
