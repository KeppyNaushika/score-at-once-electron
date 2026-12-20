"use client"

import { CornerDownLeftIcon, Loader2Icon } from "lucide-react"
import { type FormEvent, type KeyboardEvent, useState } from "react"

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/ui/input-group"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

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
  const [draft, setDraft] = useState("")
  /** 日本語入力の変換中（変換を確定する Enter で送らないため） */
  const [isComposing, setIsComposing] = useState(false)

  const send = async () => {
    const text = draft.trim()
    if (text === "" || isSending) return
    // 送ったらすぐ欄を空ける（送っている間も次の発言を書ける）
    setDraft("")
    try {
      await onSubmit(text)
    } catch {
      // 送れなかったら、まだ何も書き足していなければ書いた発言を戻す（書き直さずに送り直せる）
      setDraft((current) => (current === "" ? text : current))
    }
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void send()
  }

  // Enter で送る。Shift+Enter は改行、変換中の Enter は変換の確定
  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter") return
    if (isComposing || event.nativeEvent.isComposing) return
    if (event.shiftKey) return
    event.preventDefault()
    void send()
  }

  return (
    <div className="space-y-1">
      <form className="w-full" onSubmit={handleSubmit}>
        <InputGroup className="overflow-hidden">
          <InputGroupTextarea
            aria-label="AI への発言"
            placeholder="採点の基準を伝える（例：誤字は1字まで許す）"
            className="field-sizing-content max-h-48 min-h-16"
            value={draft}
            onChange={(event) => setDraft(event.currentTarget.value)}
            onKeyDown={handleKeyDown}
            onCompositionStart={() => setIsComposing(true)}
            onCompositionEnd={() => setIsComposing(false)}
          />
          <InputGroupAddon align="block-end" className="justify-between gap-1">
            <div className="flex items-center gap-1">
              <Select
                aria-label="発言を向ける設問"
                value={targetQuestionId ?? ALL_QUESTIONS}
                onChange={(selectedKey) => {
                  if (selectedKey === null) return
                  const questionId = String(selectedKey)
                  onTargetQuestionIdChange(
                    questionId === ALL_QUESTIONS ? null : questionId
                  )
                }}
              >
                <SelectTrigger className="border-none bg-transparent font-medium text-muted-foreground shadow-none transition-colors hover:bg-accent hover:text-foreground aria-expanded:bg-accent aria-expanded:text-foreground">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem id={ALL_QUESTIONS}>すべての設問</SelectItem>
                  {questions.map((question) => (
                    <SelectItem key={question.id} id={question.id}>
                      {question.cropRegion.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <InputGroupButton
              type="submit"
              size="icon-sm"
              variant="default"
              aria-label="送る"
              isDisabled={isSending}
            >
              {isSending ? (
                <Loader2Icon className="size-4 animate-spin" />
              ) : (
                <CornerDownLeftIcon className="size-4" />
              )}
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
      </form>
    </div>
  )
}
