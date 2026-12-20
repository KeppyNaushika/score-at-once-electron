"use client"

import { Check } from "lucide-react"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import type { QuestionAnswerRegionRow } from "@/queries/cropRegion"
import type { StudentAnswerImageWithExamPageAndStudent } from "@/types/prismaExtensions"
import { toScoringStatus } from "@/types/scoringStatus.types"

import { AiChatAnswerImages } from "./AiChatAnswerImages"
import { answerNumberOf } from "./utils/aiConversation"
import {
  type AiGradingConfirmationRow,
  type AiGradingQuestionRow,
  verdictLabel,
} from "./utils/aiProposals"

/** 確認への答え方（返信の候補） */
export interface ConfirmationAnswerActions {
  onChoose: (confirmationId: string, optionId: string) => void
  onDelegate: (confirmationId: string) => void
  onInsist: (confirmationId: string) => void
  /** 「その他」: 扱いを書いて答える */
  onOther: (confirmationId: string, otherText: string) => Promise<unknown>
}

export interface ConfirmationBodyProps extends ConfirmationAnswerActions {
  question: AiGradingQuestionRow
  confirmation: AiGradingConfirmationRow
  cropRegion: QuestionAnswerRegionRow | undefined
  studentAnswerImages: readonly StudentAnswerImageWithExamPageAndStudent[]
  isBusy: boolean
}

const optionRowClassName =
  "flex h-auto w-full items-start justify-start gap-3 rounded-lg border border-border bg-background px-3 py-2 text-left text-sm font-normal whitespace-normal transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60 aria-pressed:border-primary aria-pressed:bg-primary/5"

/**
 * 確認1件（問い・答案・選択肢）。選択肢は最近のチャットの「選んで答える問い」と同じく、
 * 1行に1つ、番号・名前・説明を縦に並べる。最後の「その他」は行の中に入力欄が開く。
 * 「AI に任せる」「この論点はこだわる」は選択肢の下に控えめに置く
 */
export function AiConfirmationBody({
  question,
  confirmation,
  cropRegion,
  studentAnswerImages,
  isBusy,
  onChoose,
  onDelegate,
  onInsist,
  onOther,
}: ConfirmationBodyProps) {
  const scaleLevels = question.cropRegion.scoreScale?.levels ?? []
  const isOther =
    confirmation.answeredAt !== null &&
    confirmation.otherText !== "" &&
    !confirmation.options.some((option) => option.chosen)
  const [isOtherOpen, setIsOtherOpen] = useState(false)
  const [otherText, setOtherText] = useState(
    isOther ? confirmation.otherText : ""
  )
  const submitOther = () => {
    const text = otherText.trim()
    if (text === "") return
    void onOther(confirmation.id, text).then(
      () => setIsOtherOpen(false),
      () => undefined
    )
  }

  return (
    <div className="space-y-2">
      <AiConfirmationAsked
        question={question}
        confirmation={confirmation}
        cropRegion={cropRegion}
        studentAnswerImages={studentAnswerImages}
      />
      <ol
        className="space-y-1.5"
        aria-label={`「${confirmation.title}」の選択肢`}
      >
        {confirmation.options.map((option, index) => {
          const status = toScoringStatus(option.setStatus)
          const isChosen = option.chosen && confirmation.delegatedAt === null
          return (
            <li key={option.id}>
              <Button
                variant="ghost"
                className={optionRowClassName}
                isDisabled={isBusy}
                aria-pressed={isChosen}
                onPress={() => onChoose(confirmation.id, option.id)}
              >
                <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded border text-xs tabular-nums">
                  {isChosen ? <Check className="size-3.5" /> : index + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">
                    {option.label}
                    {option.recommended && (
                      <span className="ml-2 text-xs font-normal text-primary">
                        おすすめ
                      </span>
                    )}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {option.description ||
                      `${verdictLabel(
                        {
                          status,
                          partialScore: option.setScore,
                          scaleLevelId: option.setScaleLevelId,
                        },
                        scaleLevels
                      )}と判定します。`}
                  </span>
                </span>
              </Button>
            </li>
          )
        })}
        <li>
          {isOtherOpen ? (
            <div className="space-y-2 rounded-lg border bg-background p-2">
              <Textarea
                autoFocus
                rows={2}
                value={otherText}
                aria-label={`「${confirmation.title}」への答え`}
                placeholder="採点での扱いを書いてください"
                onChange={(event) => setOtherText(event.target.value)}
                onKeyDown={(event) => {
                  if (
                    event.key === "Enter" &&
                    !event.shiftKey &&
                    !event.nativeEvent.isComposing
                  ) {
                    event.preventDefault()
                    submitOther()
                  }
                  if (event.key === "Escape") {
                    event.stopPropagation()
                    setIsOtherOpen(false)
                  }
                }}
              />
              <div className="flex justify-end gap-1">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onPress={() => setIsOtherOpen(false)}
                >
                  やめる
                </Button>
                <Button
                  type="button"
                  size="sm"
                  isDisabled={otherText.trim() === "" || isBusy}
                  onPress={submitOther}
                >
                  答える
                </Button>
              </div>
            </div>
          ) : (
            <Button
              variant="ghost"
              className={optionRowClassName}
              isDisabled={isBusy}
              aria-pressed={isOther}
              onPress={() => setIsOtherOpen(true)}
            >
              <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded border text-xs tabular-nums">
                {isOther ? (
                  <Check className="size-3.5" />
                ) : (
                  confirmation.options.length + 1
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-medium">その他</span>
                <span className="block text-xs text-muted-foreground">
                  {isOther ? confirmation.otherText : "扱いを書いて答える"}
                </span>
              </span>
            </Button>
          )}
        </li>
      </ol>
      <div className="flex flex-wrap gap-1">
        <Button
          type="button"
          size="sm"
          variant={confirmation.delegatedAt !== null ? "secondary" : "ghost"}
          isDisabled={isBusy}
          aria-pressed={confirmation.delegatedAt !== null}
          onPress={() => onDelegate(confirmation.id)}
        >
          AI に任せる
        </Button>
        <Button
          type="button"
          size="sm"
          variant={confirmation.insistedAt !== null ? "secondary" : "ghost"}
          isDisabled={isBusy}
          aria-pressed={confirmation.insistedAt !== null}
          onPress={() => onInsist(confirmation.id)}
        >
          この論点はこだわる
        </Button>
      </div>
    </div>
  )
}

/** 確認の問いと、確認に出した答案（答える前のチャットの記録にも、答える欄にも出す） */
export function AiConfirmationAsked({
  question,
  confirmation,
  cropRegion,
  studentAnswerImages,
}: Pick<
  ConfirmationBodyProps,
  "question" | "confirmation" | "cropRegion" | "studentAnswerImages"
>) {
  return (
    <>
      <p>
        {confirmation.blocking && (
          <span className="mr-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-900">
            先に確認
          </span>
        )}
        {confirmation.questionText}
      </p>
      <AiChatAnswerImages
        answers={confirmation.members.map((member) => ({
          examStudentId: member.examStudentId,
          answerNumber: answerNumberOf(question, member.examStudentId),
        }))}
        cropRegion={cropRegion}
        studentAnswerImages={studentAnswerImages}
        label="確認に出した答案"
      />
    </>
  )
}
