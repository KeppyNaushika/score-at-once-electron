"use client"

import { type Ref, useState } from "react"

import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import type { QuestionAnswerRegionRow } from "@/queries/cropRegion"
import type { StudentAnswerImageWithExamPageAndStudent } from "@/types/prismaExtensions"
import { toScoringStatus } from "@/types/scoringStatus.types"

import { AiAnswerCrop } from "./AiAnswerCrop"
import { answerOfConfirmation, rejudgeOutcomeOf } from "./utils/aiProgress"
import {
  type AiGradingConfirmationRow,
  type AiGradingQuestionRow,
  verdictLabel,
} from "./utils/aiProposals"

interface AiConfirmationTurnProps {
  question: AiGradingQuestionRow
  confirmation: AiGradingConfirmationRow
  cropRegion: QuestionAnswerRegionRow | undefined
  answerImageOf: (
    examStudentId: string
  ) => StudentAnswerImageWithExamPageAndStudent | undefined
  /** 次に答える確認か（最初の選択肢にフォーカスを置く） */
  isCurrent: boolean
  isBusy: boolean
  onChoose: (optionId: string) => Promise<unknown>
  onOther: (otherText: string) => Promise<unknown>
  /** 次に答える確認へ巻き取るための参照 */
  listItemRef?: Ref<HTMLLIElement>
}

const bubbleClassName = "w-fit max-w-[85%] rounded-2xl px-3 py-2 text-sm"
const choiceClassName =
  "w-full rounded-md border bg-background px-3 py-2 text-left hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60"

/**
 * 確認1つ分のやり取り。AI の問い（答案の切り出しと問い）、先生の答え（変更できる）、
 * 「その他」なら判断し直した結果を、チャットの吹き出しで並べる。選択肢は Claude Code の
 * 選択肢と同じ形（おすすめは先頭、最後に「その他」）
 */
export function AiConfirmationTurn({
  question,
  confirmation,
  cropRegion,
  answerImageOf,
  isCurrent,
  isBusy,
  onChoose,
  onOther,
  listItemRef,
}: AiConfirmationTurnProps) {
  const answer = answerOfConfirmation(confirmation)
  const [isEditing, setIsEditing] = useState(false)
  const [isOtherOpen, setIsOtherOpen] = useState(false)
  const [otherText, setOtherText] = useState("")
  const scaleLevels = question.cropRegion.scoreScale?.levels ?? []
  const isChoosing = answer === null || isEditing
  const rejudge =
    answer?.kind === "other" && !isEditing
      ? rejudgeOutcomeOf(question, confirmation, scaleLevels)
      : null

  const finishEditing = () => {
    setIsEditing(false)
    setIsOtherOpen(false)
    setOtherText("")
  }
  const submitOther = () => {
    const text = otherText.trim()
    if (text === "") return
    // 失敗はクエリの共通の口がトーストで知らせる。入力は残して直せるようにする
    void onOther(text).then(finishEditing, () => undefined)
  }

  return (
    <li ref={listItemRef} className="space-y-2">
      <div className={`${bubbleClassName} space-y-2 bg-muted`}>
        <p className="font-medium">{confirmation.title}</p>
        <p>{confirmation.questionText}</p>
        {cropRegion && (
          <ul
            className="grid grid-cols-2 gap-2 sm:grid-cols-3"
            aria-label="確認に出した答案"
          >
            {confirmation.members.map((member) => {
              const answerImage = answerImageOf(member.examStudentId)
              return (
                <li
                  key={member.id}
                  className="rounded border bg-background p-1"
                >
                  {answerImage ? (
                    <AiAnswerCrop
                      imagePath={answerImage.imagePath}
                      cropRegion={cropRegion}
                    />
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      答案の画像がありません
                    </p>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {isChoosing ? (
        <div className="ml-auto w-full max-w-[85%] space-y-1">
          <ol className="space-y-1" aria-label="選択肢">
            {confirmation.options.map((option, index) => (
              <li key={option.id}>
                <button
                  type="button"
                  autoFocus={isCurrent && index === 0}
                  disabled={isBusy}
                  aria-pressed={option.chosen}
                  className={`${choiceClassName} ${option.chosen ? "border-primary" : ""}`}
                  onClick={() =>
                    void onChoose(option.id).then(
                      finishEditing,
                      () => undefined
                    )
                  }
                >
                  <div className="font-medium">
                    {index + 1}. {option.label}
                    {option.recommended && (
                      <span className="ml-1 text-sm text-primary">
                        （おすすめ）
                      </span>
                    )}
                  </div>
                  <div className="text-sm text-muted-foreground">
                    {option.description ||
                      `${verdictLabel(
                        {
                          status: toScoringStatus(option.setStatus),
                          partialScore: option.setScore,
                          scaleLevelId: option.setScaleLevelId,
                        },
                        scaleLevels
                      )}と判定します。`}
                  </div>
                </button>
              </li>
            ))}
            <li>
              <button
                type="button"
                disabled={isBusy}
                aria-pressed={answer?.kind === "other"}
                className={`${choiceClassName} ${answer?.kind === "other" ? "border-primary" : ""}`}
                onClick={() => {
                  setIsOtherOpen(true)
                  if (answer?.kind === "other") setOtherText(answer.text)
                }}
              >
                <div className="font-medium">
                  {confirmation.options.length + 1}. その他
                </div>
                <div className="text-sm text-muted-foreground">
                  採点での扱いを入力してください。AI
                  がこの答案を判断し直します。
                </div>
              </button>
            </li>
          </ol>
          {isOtherOpen && (
            <div className="space-y-2">
              <Textarea
                autoFocus
                value={otherText}
                rows={2}
                aria-label="採点での扱い"
                placeholder="例：書き直した答案は、最後に書かれた答えで判定する"
                onChange={(event) => setOtherText(event.target.value)}
                onKeyDown={(event) => {
                  if (
                    event.key === "Enter" &&
                    (event.metaKey || event.ctrlKey) &&
                    !event.nativeEvent.isComposing
                  ) {
                    event.preventDefault()
                    submitOther()
                  }
                }}
              />
              <div className="flex justify-end">
                <Button
                  type="button"
                  size="sm"
                  disabled={otherText.trim() === "" || isBusy}
                  onClick={submitOther}
                >
                  この扱いで判断し直す
                </Button>
              </div>
            </div>
          )}
          {isEditing && (
            <div className="flex justify-end">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={finishEditing}
              >
                変更をやめる
              </Button>
            </div>
          )}
        </div>
      ) : (
        answer && (
          <div className="ml-auto flex w-fit max-w-[85%] items-end gap-1">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="text-muted-foreground"
              aria-label={`「${answer.text}」の答えを変更`}
              onClick={() => setIsEditing(true)}
            >
              変更
            </Button>
            <p
              className={`${bubbleClassName} bg-primary whitespace-pre-wrap text-primary-foreground`}
            >
              {answer.text}
            </p>
          </div>
        )
      )}

      {rejudge && (
        <div className={`${bubbleClassName} bg-muted`}>
          {rejudge.kind === "running" && (
            <span className="flex items-center gap-2">
              <Spinner className="size-4 text-muted-foreground" />
              判断し直しています
            </span>
          )}
          {rejudge.kind === "ended" && <>判断し直しました：{rejudge.summary}</>}
          {rejudge.kind === "failed" && (
            <span className="text-destructive">
              判断し直せませんでした。{rejudge.errorMessage}
            </span>
          )}
        </div>
      )}
    </li>
  )
}
