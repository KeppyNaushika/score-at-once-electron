"use client"

import { Keyboard } from "lucide-react"

import { useKeyBindings } from "@/components/exams/07-score-at-once/hooks/useKeyBindings"
import {
  KEYBOARD_HELP_SECTIONS,
  type KeyboardHelpSection,
} from "@/components/exams/07-score-at-once/ScoringMain/constants/keyboardShortcuts"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { formatKeyForDisplay, getShortcutLabel } from "@/lib/shortcutCatalog"

interface KeyboardHelpDialogProps {
  showKeyboardHelp: boolean
  onShowKeyboardHelpChange: (show: boolean) => void
  /** 載せる項目（省けば 07 の採点画面のもの。08 は効くキーだけの一覧を渡す） */
  sections?: readonly KeyboardHelpSection[]
}

export function KeyboardHelpDialog({
  showKeyboardHelp,
  onShowKeyboardHelpChange,
  sections = KEYBOARD_HELP_SECTIONS,
}: KeyboardHelpDialogProps) {
  // 一覧は実際に効く割り当て（利用者の設定を反映したもの）から作る
  const { keyBindings } = useKeyBindings()
  const displayKey = (commandId: string) =>
    formatKeyForDisplay(keyBindings[commandId])

  return (
    <DialogTrigger
      isOpen={showKeyboardHelp}
      onOpenChange={onShowKeyboardHelpChange}
    >
      <Button variant="outline" size="sm">
        <Keyboard className="mr-2 h-4 w-4" />
        ショートカットキー
      </Button>
      <Dialog className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>ショートカットキー</DialogTitle>
          <DialogDescription>
            いま使えるキーの一覧です。キーは設定画面の「ショートカットキー」で変えられます
          </DialogDescription>
        </DialogHeader>
        <div className="grid max-h-[70vh] grid-cols-2 gap-6 overflow-y-auto pr-2">
          {sections.map((section) => (
            <div key={section.title}>
              <h4 className="mb-3 font-medium">{section.title}</h4>
              <div className="space-y-2 text-sm">
                {section.commandIds.map((commandId) => (
                  <div key={commandId} className="flex justify-between gap-2">
                    <span>{getShortcutLabel(commandId)}</span>
                    <code className="rounded bg-gray-100 px-2 py-1">
                      {displayKey(commandId)}
                    </code>
                  </div>
                ))}
                {section.showChoiceSelect && (
                  <div className="flex justify-between gap-2">
                    <span>番号の項目のチェックを入れる・外す（採点項目）</span>
                    <code className="rounded bg-gray-100 px-2 py-1">
                      {displayKey("choice.select1")}〜
                      {displayKey("choice.select9")}
                    </code>
                  </div>
                )}
                {section.showPartialScoreStart && (
                  <div className="flex justify-between gap-2">
                    <span>部分点の入力を始める</span>
                    <code className="rounded bg-gray-100 px-2 py-1">
                      {displayKey("scoring.openPartialWith0")}〜
                      {displayKey("scoring.openPartialWith9")}・
                      {displayKey("scoring.openPartialWithDot")}
                    </code>
                  </div>
                )}
                {/* 類型方式の設問では、同じ数字キーが部分点の代わりに類型を並び順に選ぶ */}
                {section.showPartialScoreStart && (
                  <div className="flex justify-between gap-2">
                    <span>
                      類型を選ぶ（類型方式の設問。1
                      が先頭の類型。正答・誤答・部分点のキーは効きません）
                    </span>
                    <code className="h-fit rounded bg-gray-100 px-2 py-1 whitespace-nowrap">
                      {displayKey("scoring.openPartialWith1")}〜
                      {displayKey("scoring.openPartialWith9")}
                    </code>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </Dialog>
    </DialogTrigger>
  )
}
