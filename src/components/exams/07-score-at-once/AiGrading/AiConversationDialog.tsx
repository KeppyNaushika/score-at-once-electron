"use client"

import { useMutation, useQuery } from "@tanstack/react-query"
import { useState } from "react"

import {
  Conversation,
  ConversationContent,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation"
import { Suggestion, Suggestions } from "@/components/ai-elements/suggestion"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { formatUsd, summarizeRunCosts } from "@/lib/aiUsageCost"
import {
  addToAiGradingMemoryMutation,
  type AiGradingSessionRow,
  answerAiGradingOtherMutation,
  applyAiGradingMemoryUpdateMutation,
  chooseAiGradingOptionMutation,
  completeAiGradingProposalsMutation,
  delegateAiGradingConfirmationMutation,
  delegateRestAiGradingMutation,
  dismissAiGradingMemoryUpdateMutation,
  insistAiGradingConfirmationMutation,
  retryAiGradingQuestionMutation,
  sendAiGradingMessageMutation,
} from "@/queries/aiGrading"
import { aiPricingQuery } from "@/queries/aiProvider"
import type { QuestionAnswerRegionRow } from "@/queries/cropRegion"
import type { AiGradingStreamProgress } from "@/types/aiGrading.types"
import type { StudentAnswerImageWithExamPageAndStudent } from "@/types/prismaExtensions"

import { AiChatAnswerImages } from "./AiChatAnswerImages"
import { AiChatComposer } from "./AiChatComposer"
import { AiChatConfirmationGroup } from "./AiChatConfirmationGroup"
import { AiAssistantMessage, AiUserMessage } from "./AiChatMessages"
import { AiMemoryUpdateRow } from "./AiMemoryUpdateRow"
import { AiMethodSuggestionTurn } from "./AiMethodSuggestionTurn"
import { AiPendingConfirmations } from "./AiPendingConfirmations"
import { AiProgressBubble } from "./AiProgressBubble"
import { AiSentSteps } from "./AiSentSteps"
import {
  answerNumberOf,
  chatItemsOf,
  formatChatTime,
} from "./utils/aiConversation"
import {
  costedRequestsOf,
  progressOfQuestion,
  summaryOfQuestion,
} from "./utils/aiProgress"
import { isConfirmationAnswered, phaseOfQuestion } from "./utils/aiProposals"

interface AiConversationDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  examId: string
  session: AiGradingSessionRow
  /** 設問 id → 採点領域（答案の切り出しに使う） */
  cropRegionsById: ReadonlyMap<string, QuestionAnswerRegionRow>
  studentAnswerImages: readonly StudentAnswerImageWithExamPageAndStudent[]
  /** 届いている途中の返事の様子（依頼 id → 様子） */
  streams: ReadonlyMap<string, AiGradingStreamProgress>
}

/**
 * AI採点の会話（回全体で1本。docs/vlm-grading-design.md §3-4b）。見た目は一般的なチャットアプリ
 * （ChatGPT）に寄せる: AI の発言は本文、先生の発言は右の吹き出し、確認への答えは返信の候補、
 * 入力欄は下に常に置く。最後の「AI提案を画面で見る」で AI提案を完了する
 */
export function AiConversationDialog(props: AiConversationDialogProps) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      {props.open && <AiConversationContent {...props} />}
    </Dialog>
  )
}

function AiConversationContent({
  onOpenChange,
  examId,
  session,
  cropRegionsById,
  studentAnswerImages,
  streams,
}: AiConversationDialogProps) {
  const { data: pricing } = useQuery(aiPricingQuery())
  const choose = useMutation(chooseAiGradingOptionMutation(examId))
  const answerOther = useMutation(answerAiGradingOtherMutation(examId))
  const delegate = useMutation(delegateAiGradingConfirmationMutation(examId))
  const insist = useMutation(insistAiGradingConfirmationMutation(examId))
  const sendMessage = useMutation(sendAiGradingMessageMutation(examId))
  const delegateRest = useMutation(delegateRestAiGradingMutation(examId))
  const complete = useMutation(completeAiGradingProposalsMutation(examId))
  const retry = useMutation(retryAiGradingQuestionMutation(examId))
  const addToMemory = useMutation(addToAiGradingMemoryMutation(examId))
  const applyMemory = useMutation(applyAiGradingMemoryUpdateMutation(examId))
  const dismissMemory = useMutation(
    dismissAiGradingMemoryUpdateMutation(examId)
  )
  const [targetQuestionId, setTargetQuestionId] = useState<string | null>(null)

  const { questions } = session
  const phases = new Map(
    questions.map((question) => [question.id, phaseOfQuestion(question)])
  )
  const isRunning = questions.some(
    (question) => phases.get(question.id)?.kind === "running"
  )
  const unansweredCount = questions
    .flatMap((question) => question.confirmations)
    .filter((confirmation) => !isConfirmationAnswered(confirmation)).length
  /** 確認に答え終えて、完了を待っている設問 */
  const completableQuestions = questions.filter((question) => {
    const phase = phases.get(question.id)
    return phase?.kind === "confirming" && phase.unansweredCount === 0
  })
  /** 判定待ちの答案（先に聞くことにして、まだ判定していない答案）の数 */
  const waitingCount = questions.reduce(
    (acc, question) => acc + (summaryOfQuestion(question)?.waitingCount ?? 0),
    0
  )
  const isDone = unansweredCount === 0 && !isRunning
  const isBusy =
    choose.isPending ||
    answerOther.isPending ||
    delegate.isPending ||
    insist.isPending

  const costTarget = session
  const sessionCost = pricing
    ? summarizeRunCosts(
        [
          ...questions.flatMap((question) =>
            costedRequestsOf(question, costTarget)
          ),
          // メモリの見直しも、回と同じ送信先へのその場の送信
          ...session.memoryUpdates.map((update) => ({
            provider: session.provider,
            model: session.model,
            mode: "realtime",
            inputTokens: update.inputTokens,
            outputTokens: update.outputTokens,
            cacheReadTokens: update.cacheReadTokens,
            cacheWriteTokens: update.cacheWriteTokens,
          })),
        ],
        pricing
      )
    : null
  const items = chatItemsOf(session)
  const now = new Date()
  const submit = (text: string) =>
    sendMessage.mutateAsync({
      sessionId: session.id,
      questionId: targetQuestionId,
      text,
    })

  const finish = () => {
    if (completableQuestions.length === 0) {
      onOpenChange(false)
      return
    }
    complete.mutate(
      completableQuestions.map((question) => question.id),
      { onSuccess: () => onOpenChange(false) }
    )
  }

  return (
    <DialogContent
      className="flex h-[92vh] w-[95vw] max-w-none flex-col gap-3 sm:max-w-[95vw]"
      onInteractOutside={(event) => event.preventDefault()}
    >
      <DialogHeader>
        <DialogTitle>AI採点</DialogTitle>
        <DialogDescription className="sr-only">
          AI
          と会話しながら採点の基準をすり合わせます。答えは後から変更できます。
        </DialogDescription>
      </DialogHeader>

      <Conversation className="min-h-0 flex-1">
        <ConversationContent>
          {items.map((item) => {
            switch (item.kind) {
              case "sent":
                return (
                  <AiSentSteps
                    key={item.key}
                    session={session}
                    question={item.question}
                    request={item.request}
                    hasModelAnswerImage={Boolean(
                      cropRegionsById.get(item.question.cropRegionId)?.examPage
                        .imagePath
                    )}
                    pricing={pricing}
                    now={now}
                  />
                )
              case "reply": {
                const summary = item.isLatest
                  ? summaryOfQuestion(item.question)
                  : null
                return (
                  <AiAssistantMessage
                    key={item.key}
                    time={formatChatTime(item.at, now)}
                  >
                    <p>
                      <span className="font-medium">
                        {item.question.cropRegion.label}：
                      </span>
                      {item.text}
                    </p>
                    <AiChatAnswerImages
                      answers={item.request.replyAnswers.map((replyAnswer) => ({
                        examStudentId: replyAnswer.examStudentId,
                        answerNumber: answerNumberOf(
                          item.question,
                          replyAnswer.examStudentId
                        ),
                      }))}
                      cropRegion={cropRegionsById.get(
                        item.question.cropRegionId
                      )}
                      studentAnswerImages={studentAnswerImages}
                      label="説明で触れた答案"
                    />
                    {summary && (
                      <p className="text-xs text-muted-foreground">
                        判定 {summary.judgedCount}件
                        {summary.verdictCounts &&
                          `（${summary.verdictCounts}）`}
                        {summary.provisionalCount > 0 &&
                          `・うち仮 ${summary.provisionalCount}件`}
                        {summary.waitingCount > 0 &&
                          `・判定待ち ${summary.waitingCount}件`}
                      </p>
                    )}
                  </AiAssistantMessage>
                )
              }
              case "methodSuggestion":
                return (
                  <AiMethodSuggestionTurn
                    key={item.key}
                    examId={examId}
                    question={item.question}
                    onChangeMethod={() => onOpenChange(false)}
                  />
                )
              case "confirmationGroup":
                return (
                  <AiChatConfirmationGroup
                    key={item.key}
                    now={now}
                    question={item.question}
                    confirmations={item.confirmations}
                    cropRegion={cropRegionsById.get(item.question.cropRegionId)}
                    studentAnswerImages={studentAnswerImages}
                    isBusy={isBusy}
                    onChoose={(confirmationId, optionId) =>
                      choose.mutate({ confirmationId, optionId })
                    }
                    onDelegate={(confirmationId) =>
                      delegate.mutate(confirmationId)
                    }
                    onInsist={(confirmationId) => insist.mutate(confirmationId)}
                    onOther={(confirmationId, otherText) =>
                      answerOther.mutateAsync({ confirmationId, otherText })
                    }
                    isAddingToMemory={addToMemory.isPending}
                    onAddToMemory={(text) =>
                      addToMemory.mutate({
                        sessionId: session.id,
                        text,
                        questionId: item.question.id,
                      })
                    }
                  />
                )
              case "failure":
                return (
                  <p
                    key={item.key}
                    className="flex items-start gap-2 px-1 text-xs text-destructive"
                    data-testid="ai-failure"
                  >
                    <span className="min-w-0 flex-1">
                      {item.question.cropRegion.label}：うまくいきませんでした。
                      {item.errorMessage}
                    </span>
                    {item.canRetry && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={retry.isPending}
                        onClick={() => retry.mutate(item.question.id)}
                      >
                        もう一度送る
                      </Button>
                    )}
                    <span className="shrink-0 text-muted-foreground tabular-nums">
                      {formatChatTime(item.at, now)}
                    </span>
                  </p>
                )
              case "teacher":
                return (
                  <AiUserMessage
                    key={item.key}
                    time={formatChatTime(item.at, now)}
                    menu={[
                      {
                        label: "この発言をメモリに追加",
                        disabled: addToMemory.isPending,
                        onSelect: () =>
                          addToMemory.mutate({
                            sessionId: session.id,
                            text: item.text,
                            questionId: item.questionId,
                          }),
                      },
                    ]}
                  >
                    {item.questionLabel && (
                      <span className="text-xs text-muted-foreground">
                        {item.questionLabel}へ
                      </span>
                    )}
                    <p className="whitespace-pre-wrap">{item.text}</p>
                  </AiUserMessage>
                )
              case "memoryUpdate":
                return (
                  <AiMemoryUpdateRow
                    key={item.key}
                    session={session}
                    update={item.update}
                    pricing={pricing}
                    now={now}
                    isBusy={applyMemory.isPending || dismissMemory.isPending}
                    onApply={(updateId) => applyMemory.mutate(updateId)}
                    onDismiss={(updateId) => dismissMemory.mutate(updateId)}
                  />
                )
            }
          })}
          {questions.map((question) => {
            const progress = progressOfQuestion(question, streams)
            return progress ? (
              <AiAssistantMessage key={`progress-${question.id}`}>
                <AiProgressBubble
                  questionLabel={question.cropRegion.label}
                  progress={progress}
                />
              </AiAssistantMessage>
            ) : null
          })}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>

      {/* 回の状態（AI の発言ではなくアプリの知らせなので、チャットに入れず入力欄の上に出す） */}
      <div
        className="flex items-center gap-2 text-xs text-muted-foreground"
        data-testid="ai-session-status"
      >
        <span className="min-w-0 flex-1">
          {isRunning
            ? "AI が判断しています"
            : unansweredCount > 0
              ? `確認に答えていない問いが ${unansweredCount}件あります`
              : waitingCount > 0
                ? `まだ判定していない答案が ${waitingCount}件あります（下に書いて AI に伝えるか、残りを AI に任せてください）`
                : "すべての答案の判定がそろいました"}
        </span>
        {sessionCost && (
          <span className="shrink-0 tabular-nums">
            この回の料金の概算 {formatUsd(sessionCost.pricedUsd)}
            {sessionCost.unpriced.length > 0 && "＋"}
          </span>
        )}
      </div>
      {(unansweredCount > 0 || (waitingCount > 0 && !isRunning)) && (
        <Suggestions aria-label="会話の操作">
          <Suggestion
            suggestion="残りは AI に任せる"
            disabled={delegateRest.isPending}
            onClick={() => delegateRest.mutate(session.id)}
          />
        </Suggestions>
      )}
      {isDone && (
        <div className="flex flex-wrap items-end justify-between gap-2 border-t pt-2">
          <Button
            type="button"
            className="ml-auto"
            disabled={complete.isPending}
            onClick={finish}
          >
            AI提案を画面で見る
          </Button>
        </div>
      )}
      <AiPendingConfirmations
        questions={questions}
        cropRegionsById={cropRegionsById}
        studentAnswerImages={studentAnswerImages}
        isBusy={isBusy}
        onChoose={(confirmationId, optionId) =>
          choose.mutate({ confirmationId, optionId })
        }
        onDelegate={(confirmationId) => delegate.mutate(confirmationId)}
        onInsist={(confirmationId) => insist.mutate(confirmationId)}
        onOther={(confirmationId, otherText) =>
          answerOther.mutateAsync({ confirmationId, otherText })
        }
      />
      <AiChatComposer
        questions={questions}
        targetQuestionId={targetQuestionId}
        onTargetQuestionIdChange={setTargetQuestionId}
        isSending={sendMessage.isPending}
        onSubmit={submit}
      />
    </DialogContent>
  )
}
