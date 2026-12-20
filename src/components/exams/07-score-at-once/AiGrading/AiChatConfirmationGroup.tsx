"use client"

import { Check } from "lucide-react"
import { useState } from "react"

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { QuestionAnswerRegionRow } from "@/queries/cropRegion"
import type { StudentAnswerImageWithExamPageAndStudent } from "@/types/prismaExtensions"

import { AiAssistantMessage, AiUserMessage } from "./AiChatMessages"
import {
  AiConfirmationBody,
  type ConfirmationAnswerActions,
} from "./AiConfirmationBody"
import { confirmationAnswerText, formatChatTime } from "./utils/aiConversation"
import {
  type AiGradingConfirmationRow,
  type AiGradingQuestionRow,
  isConfirmationAnswered,
} from "./utils/aiProposals"

interface AiChatConfirmationGroupProps extends ConfirmationAnswerActions {
  question: AiGradingQuestionRow
  /** AI が同じ回に出した確認（一度に聞かれたもの） */
  confirmations: readonly AiGradingConfirmationRow[]
  cropRegion: QuestionAnswerRegionRow | undefined
  studentAnswerImages: readonly StudentAnswerImageWithExamPageAndStudent[]
  isBusy: boolean
  /** 時刻の見せ方の基準（今日なら時刻だけ） */
  now: Date
  /** 答えの吹き出しの右クリック「この答えをメモリに追加」（問いと答えを1つの文にして渡す） */
  onAddToMemory: (text: string) => void
  isAddingToMemory: boolean
}

/**
 * AI が一度に聞いた確認（チャットの記録。聞かれた位置から動かさない）。いくつもあるときはタブで横に並べる。
 * 答えていない確認は問いと答案だけを出し、答えるのは入力欄の上の「答え待ち」（`AiPendingConfirmations.tsx`）。
 * 答えた確認は選択肢を出し、押し直せば答えを変えられる。全部答えると、答えの一覧を先生の発言として出す
 */
export function AiChatConfirmationGroup({
  question,
  confirmations,
  cropRegion,
  studentAnswerImages,
  isBusy,
  now,
  onAddToMemory,
  isAddingToMemory,
  ...actions
}: AiChatConfirmationGroupProps) {
  const [activeId, setActiveId] = useState(confirmations[0]?.id ?? "")
  const answers = confirmations.map((confirmation) => ({
    confirmation,
    text: confirmationAnswerText(confirmation),
  }))
  const isAllAnswered = answers.every((answer) => answer.text !== null)

  const body = (confirmation: AiGradingConfirmationRow) =>
    isConfirmationAnswered(confirmation) ? (
      <AiConfirmationBody
        question={question}
        confirmation={confirmation}
        cropRegion={cropRegion}
        studentAnswerImages={studentAnswerImages}
        isBusy={isBusy}
        {...actions}
      />
    ) : (
      // 答えるのは入力欄の上の「答え待ち」。ここは聞かれた記録として問いだけを出す（答案の画像は答え待ちの欄に出す）
      <p>
        {confirmation.questionText}
        <span className="ml-2 rounded bg-background px-1.5 py-0.5 text-xs text-muted-foreground">
          答え待ち
        </span>
      </p>
    )

  return (
    <>
      <AiAssistantMessage
        className="w-full"
        time={
          confirmations[0]
            ? formatChatTime(confirmations[0].createdAt, now)
            : undefined
        }
      >
        <p className="text-xs text-muted-foreground">
          {question.cropRegion.label}
        </p>
        {confirmations.length > 1 ? (
          <Tabs
            selectedKey={activeId}
            onSelectionChange={(selectedKey) =>
              setActiveId(String(selectedKey))
            }
          >
            <TabsList className="h-auto flex-wrap">
              {confirmations.map((confirmation) => (
                <TabsTrigger
                  key={confirmation.id}
                  id={confirmation.id}
                  className="gap-1"
                >
                  {isConfirmationAnswered(confirmation) && (
                    <Check className="size-3.5" aria-label="答え済み" />
                  )}
                  {confirmation.title}
                </TabsTrigger>
              ))}
            </TabsList>
            {confirmations.map((confirmation) => (
              <TabsContent key={confirmation.id} id={confirmation.id}>
                {body(confirmation)}
              </TabsContent>
            ))}
          </Tabs>
        ) : (
          confirmations[0] && body(confirmations[0])
        )}
      </AiAssistantMessage>
      {isAllAnswered && (
        <AiUserMessage
          menu={[
            {
              label: "この答えをメモリに追加",
              disabled: isAddingToMemory,
              onSelect: () =>
                onAddToMemory(
                  answers
                    .map(({ confirmation, text }) => {
                      // 選択肢の名前（「部分点にする」）だけでは点数が伝わらないので、選んだ選択肢の説明も添える
                      const description =
                        confirmation.options.find((option) => option.chosen)
                          ?.description ?? ""
                      return `${confirmation.questionText}（${confirmation.title}）→ ${text}${description === "" ? "" : `（${description}）`}`
                    })
                    .join("\n")
                ),
            },
          ]}
          time={formatChatTime(
            new Date(
              Math.max(
                ...confirmations.map((confirmation) =>
                  new Date(confirmation.answeredAt ?? 0).getTime()
                )
              )
            ),
            now
          )}
        >
          <ul aria-label="確認への答え">
            {answers.map(({ confirmation, text }) => (
              <li key={confirmation.id}>
                {confirmations.length > 1 && `${confirmation.title}：`}
                {text}
              </li>
            ))}
          </ul>
        </AiUserMessage>
      )}
    </>
  )
}
