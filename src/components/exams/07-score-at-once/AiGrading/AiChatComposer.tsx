"use client"

import {
  PromptInput,
  PromptInputBody,
  PromptInputFooter,
  type PromptInputMessage,
  PromptInputSelect,
  PromptInputSelectContent,
  PromptInputSelectItem,
  PromptInputSelectTrigger,
  PromptInputSelectValue,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
} from "@/components/ai-elements/prompt-input"

import type { AiGradingQuestionRow } from "./utils/aiProposals"

/** 「すべての設問」の選択肢の値 */
const ALL_QUESTIONS = "all"

interface AiChatComposerProps {
  questions: readonly AiGradingQuestionRow[]
  /** 発言を向ける設問（null なら回の全設問） */
  targetQuestionId: string | null
  onTargetQuestionIdChange: (questionId: string | null) => void
  isSending: boolean
  onSubmit: (text: string) => Promise<unknown>
}

/**
 * 会話の入力欄（チャットアプリと同じく下に常に置く）。基準を自由に書いて AI に伝えられる。
 * 発言は回の全設問に効かせるか、設問を名指せる
 */
export function AiChatComposer({
  questions,
  targetQuestionId,
  onTargetQuestionIdChange,
  isSending,
  onSubmit,
}: AiChatComposerProps) {
  const submit = async (message: PromptInputMessage) => {
    const text = message.text.trim()
    if (text === "") return
    await onSubmit(text)
  }
  return (
    <div className="space-y-1">
      <PromptInput onSubmit={submit}>
        <PromptInputBody>
          <PromptInputTextarea
            aria-label="AI への発言"
            placeholder="採点の基準を伝える（例：誤字は1字まで許す）"
          />
        </PromptInputBody>
        <PromptInputFooter>
          <PromptInputTools>
            <PromptInputSelect
              value={targetQuestionId ?? ALL_QUESTIONS}
              onValueChange={(value) =>
                onTargetQuestionIdChange(value === ALL_QUESTIONS ? null : value)
              }
            >
              <PromptInputSelectTrigger aria-label="発言を向ける設問">
                <PromptInputSelectValue />
              </PromptInputSelectTrigger>
              <PromptInputSelectContent>
                <PromptInputSelectItem value={ALL_QUESTIONS}>
                  すべての設問
                </PromptInputSelectItem>
                {questions.map((question) => (
                  <PromptInputSelectItem key={question.id} value={question.id}>
                    {question.cropRegion.label}
                  </PromptInputSelectItem>
                ))}
              </PromptInputSelectContent>
            </PromptInputSelect>
          </PromptInputTools>
          <PromptInputSubmit
            aria-label="送る"
            status={isSending ? "submitted" : undefined}
            disabled={isSending}
          />
        </PromptInputFooter>
      </PromptInput>
    </div>
  )
}
