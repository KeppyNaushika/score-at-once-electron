"use client"

import { ChevronRight } from "lucide-react"

import { useKeyBindings } from "@/components/exams/07-score-at-once/hooks/useKeyBindings"
import { Textarea } from "@/components/ui/textarea"
import { formatKeyForDisplay } from "@/lib/shortcutCatalog"

import { useOtherInstructionKeys } from "./hooks/useOtherInstructionKeys"
import type { QuestioningFlow } from "./hooks/useQuestioningFlow"
import {
  type QuestioningScaleLevel,
  type QuestioningStepState,
  scaleColorsOf,
} from "./utils/questioningSteps"

interface AiQuestioningOptionsProps {
  state: QuestioningStepState
  flow: QuestioningFlow
  /** 設問の類型表の類型（類型の選択肢に類型の色を添える。類型方式でなければ空） */
  scaleLevels: readonly QuestioningScaleLevel[]
}

/**
 * 問いの選択肢の並び（問いの選択肢 →「自分で採点する」→「その他：再採点を指示する」）。
 * ↑↓ かクリックで焦点を移し（選ぶだけで決めない）、Enter かカードの「次へ」で決める。
 * 類型の選択肢（「A にする」）は、記号の前に類型の色の印を置く
 */
export function AiQuestioningOptions({
  state,
  flow,
  scaleLevels,
}: AiQuestioningOptionsProps) {
  const { step } = state
  const handleOtherKeyDown = useOtherInstructionKeys({
    onLeaveUpward: flow.leaveOtherTextUpward,
  })
  const pick = (entryIndex: number) => flow.setFocusedIndex(entryIndex)
  const { keyBindings } = useKeyBindings()
  /** 答案を移るキー（利用者の割り当てのまま出す） */
  const answerMoveKeys = [
    "choice.prevAnswer",
    "choice.nextAnswer",
    "navigation.moveUp",
    "navigation.moveLeft",
    "navigation.moveDown",
    "navigation.moveRight",
  ]
    .map((commandId) => formatKeyForDisplay(keyBindings[commandId]))
    .join(" ")

  return (
    <ul role="listbox" aria-label="選択肢" className="space-y-1">
      {flow.entries.map((entry, entryIndex) => {
        const isFocused = entryIndex === flow.focusedIndex
        const rowClass = `grid cursor-pointer grid-cols-[0.75rem_1fr_auto] items-baseline gap-1.5 rounded border px-1.5 py-1 text-[11px] ${
          isFocused ? "border-primary bg-primary/5" : "border-transparent"
        }`
        const cursor = (
          <span
            aria-hidden
            // 行は文字の基線でそろえる。アイコンには基線が無いので、この欄だけ中央に置く
            className={`self-center text-primary ${isFocused ? "" : "invisible"}`}
          >
            <ChevronRight className="h-3 w-3" strokeWidth={3} />
          </span>
        )
        if (entry.kind === "option") {
          const option = step.options[entry.optionIndex]
          const scaleColors = option.score
            ? scaleColorsOf(option.score, scaleLevels)
            : null
          return (
            <li
              key={option.key}
              role="option"
              aria-selected={isFocused}
              className={rowClass}
              onClick={() => pick(entryIndex)}
            >
              {cursor}
              <span className="flex items-baseline gap-1">
                {scaleColors && (
                  <span
                    aria-hidden
                    className="inline-block h-2.5 w-2.5 shrink-0 self-center rounded-sm border"
                    style={{
                      backgroundColor: scaleColors.bg,
                      borderColor: scaleColors.text,
                    }}
                  />
                )}
                {option.label}
              </span>
              {option.recommended ? (
                <span className="rounded border border-primary px-1 text-[10px] text-primary">
                  推奨
                </span>
              ) : (
                <span />
              )}
              {option.description && (
                <span className="col-start-2 col-end-4 text-[10px] text-muted-foreground">
                  {option.description}
                </span>
              )}
            </li>
          )
        }
        if (entry.kind === "manual") {
          return (
            <li
              key="manual"
              role="option"
              aria-selected={isFocused}
              className={rowClass}
              onClick={() => pick(entryIndex)}
            >
              {cursor}
              <span>自分で採点する</span>
              <span />
              {flow.canScoreManually && (
                <span className="col-start-2 col-end-4 text-[10px] text-amber-700">
                  1件でも点を付けると自分で採点になり、付けていない答案は提案の点で反映。
                  {answerMoveKeys} で答案を移り、採点キーかボタンで採点
                </span>
              )}
            </li>
          )
        }
        return (
          <li
            key="other"
            role="option"
            aria-selected={isFocused}
            className={rowClass}
            onClick={(event) => {
              if (event.target instanceof HTMLTextAreaElement) return
              pick(entryIndex)
            }}
          >
            {cursor}
            <span>その他：再採点を指示する</span>
            <span />
            <div className="col-start-2 col-end-4">
              <Textarea
                ref={flow.otherTextRef}
                aria-label="再採点への指示"
                value={flow.otherTextOf(step.id)}
                onChange={(event) =>
                  flow.setOtherText(step.id, event.target.value)
                }
                onFocus={() => flow.setFocusedIndex(entryIndex)}
                onBlur={() => flow.forgetOtherText(step.id)}
                onKeyDown={handleOtherKeyDown}
                placeholder="例：誤字は1字までなら部分点1点として採点し直して"
                className={`min-h-14 text-xs ${isFocused ? "" : "hidden"}`}
              />
            </div>
          </li>
        )
      })}
    </ul>
  )
}
