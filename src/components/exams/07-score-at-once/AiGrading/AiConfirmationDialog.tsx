"use client"

import { useMutation, useQuery } from "@tanstack/react-query"
import { useEffect, useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { formatUsd, summarizeRunCosts } from "@/lib/aiUsageCost"
import {
  answerAiGradingOtherMutation,
  chooseAiGradingOptionMutation,
  completeAiGradingProposalsMutation,
  createAiGradingPolicyMutation,
} from "@/queries/aiGrading"
import { aiPricingQuery } from "@/queries/aiProvider"
import type { QuestionAnswerRegionRow } from "@/queries/cropRegion"
import type { AiGradingStreamProgress } from "@/types/aiGrading.types"
import type { StudentAnswerImageWithExamPageAndStudent } from "@/types/prismaExtensions"

import { AiQuestionThread } from "./AiQuestionThread"
import {
  type AiCostTarget,
  answerOfConfirmation,
  costedRequestsOf,
} from "./utils/aiProgress"
import {
  type AiGradingQuestionRow,
  isConfirmationAnswered,
  phaseOfQuestion,
} from "./utils/aiProposals"

interface AiConfirmationDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  examId: string
  /** 回の設問（並び順） */
  questions: readonly AiGradingQuestionRow[]
  /** 設問 id → 採点領域（答案の切り出しに使う） */
  cropRegionsById: ReadonlyMap<string, QuestionAnswerRegionRow>
  studentAnswerImages: readonly StudentAnswerImageWithExamPageAndStudent[]
  /** 届いている途中の返事の様子（依頼 id → 様子） */
  streams: ReadonlyMap<string, AiGradingStreamProgress>
  /** 回の送り先（費用の概算に使う） */
  costTarget: AiCostTarget
}

/**
 * AI採点の回のやり取り（docs/vlm-grading-design.md §3-4）。AI の確認と先生の答えをチャットの形で
 * 残し、答えは後から変更できる。AI が判断している設問は、その様子（段階・件数・経過時間）を出す。
 * 確認の答えは書いてもすぐには完了せず、最後の「AI提案を画面で見る」で AI提案を完了する
 * （そのとき、決めた扱いを採点の方針に加えるかも選べる）
 */
export function AiConfirmationDialog(props: AiConfirmationDialogProps) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      {props.open && <AiConfirmationContent {...props} />}
    </Dialog>
  )
}

function AiConfirmationContent({
  onOpenChange,
  examId,
  questions,
  cropRegionsById,
  studentAnswerImages,
  streams,
  costTarget,
}: AiConfirmationDialogProps) {
  const { data: pricing } = useQuery(aiPricingQuery())
  const choose = useMutation(chooseAiGradingOptionMutation(examId))
  const answerOther = useMutation(answerAiGradingOtherMutation(examId))
  const complete = useMutation(completeAiGradingProposalsMutation(examId))
  const createPolicy = useMutation(createAiGradingPolicyMutation())
  const [policyConfirmationIds, setPolicyConfirmationIds] = useState<
    Set<string>
  >(() => new Set())
  const currentTurnRef = useRef<HTMLLIElement>(null)

  const phases = new Map(
    questions.map((question) => [question.id, phaseOfQuestion(question)])
  )
  const isRunning = questions.some(
    (question) => phases.get(question.id)?.kind === "running"
  )
  const firstUnanswered = questions
    .flatMap((question) => question.confirmations)
    .find((confirmation) => !isConfirmationAnswered(confirmation))
  /** 確認に答え終えて、完了を待っている設問 */
  const completableQuestions = questions.filter((question) => {
    const phase = phases.get(question.id)
    return phase?.kind === "confirming" && phase.unansweredCount === 0
  })
  /** 完了を待っている設問で決めた扱い（採点の方針に加えられる） */
  const decidedAnswers = completableQuestions.flatMap((question) =>
    question.confirmations.flatMap((confirmation) => {
      const answer = answerOfConfirmation(confirmation)
      return answer
        ? [{ confirmationId: confirmation.id, text: answer.text }]
        : []
    })
  )
  const isBusy = choose.isPending || answerOther.isPending

  const costOf = (question: AiGradingQuestionRow) =>
    pricing
      ? summarizeRunCosts(costedRequestsOf(question, costTarget), pricing)
      : null
  /** 回全体のまとめ（Claude Code の最後のまとめのように、判断が終わったら出す） */
  const sessionCost = pricing
    ? summarizeRunCosts(
        questions.flatMap((question) => costedRequestsOf(question, costTarget)),
        pricing
      )
    : null
  const judgedQuestions = questions.filter(
    (question) => question.status === "judged"
  )
  const confirmations = questions.flatMap((question) => question.confirmations)
  const sessionSummaryText = [
    `${questions.length}問のうち ${judgedQuestions.length}問の判定が終わりました`,
    `（答案 ${judgedQuestions.reduce(
      (acc, question) =>
        acc +
        new Set(question.judgments.map((judgment) => judgment.examStudentId))
          .size,
      0
    )}件`,
    confirmations.length > 0
      ? `・確認 ${confirmations.length}件のうち ${confirmations.filter(isConfirmationAnswered).length}件に答え済み`
      : "",
    sessionCost
      ? `・費用の概算 ${formatUsd(sessionCost.pricedUsd)}${sessionCost.unpriced.length > 0 ? "＋" : ""}`
      : "",
    "）。",
    firstUnanswered
      ? "残りの確認に答えてください。"
      : completableQuestions.length > 0
        ? "「AI提案を画面で見る」で AI提案を完了します。"
        : "AI提案は画面で確かめられます。",
  ].join("")

  useEffect(() => {
    currentTurnRef.current?.scrollIntoView?.({ block: "nearest" })
  }, [firstUnanswered?.id])

  const finish = () => {
    if (completableQuestions.length === 0) {
      onOpenChange(false)
      return
    }
    complete.mutate(
      completableQuestions.map((question) => question.id),
      {
        onSuccess: () => {
          decidedAnswers
            .filter((answer) =>
              policyConfirmationIds.has(answer.confirmationId)
            )
            .forEach((answer) => createPolicy.mutate(answer.text))
          onOpenChange(false)
        },
      }
    )
  }

  return (
    <DialogContent
      className="flex max-h-[90vh] flex-col sm:max-w-3xl"
      onInteractOutside={(event) => event.preventDefault()}
    >
      <DialogHeader>
        <DialogTitle>AI採点の確認</DialogTitle>
        <DialogDescription className="sr-only">
          AI からの確認と先生の答えの履歴です。答えは後から変更できます。
        </DialogDescription>
      </DialogHeader>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto pr-1">
        {questions.map((question) => (
          <AiQuestionThread
            key={question.id}
            examId={examId}
            question={question}
            cropRegion={cropRegionsById.get(question.cropRegionId)}
            studentAnswerImages={studentAnswerImages}
            streams={streams}
            cost={costOf(question)}
            currentConfirmationId={firstUnanswered?.id}
            currentTurnRef={currentTurnRef}
            isBusy={isBusy}
            onChoose={(confirmationId, optionId) =>
              choose.mutateAsync({ confirmationId, optionId })
            }
            onOther={(confirmationId, otherText) =>
              answerOther.mutateAsync({ confirmationId, otherText })
            }
            onChangeMethod={() => onOpenChange(false)}
          />
        ))}
        {!isRunning && (
          <p
            className="w-fit max-w-[85%] rounded-2xl bg-muted px-3 py-2 text-sm"
            data-testid="ai-session-summary"
          >
            {sessionSummaryText}
          </p>
        )}
      </div>

      {!firstUnanswered && !isRunning && completableQuestions.length > 0 && (
        <div className="space-y-2 border-t pt-3">
          {decidedAnswers.length > 0 && (
            <ul className="space-y-1" aria-label="確認で決めた扱い">
              {decidedAnswers.map((answer) => (
                <li
                  key={answer.confirmationId}
                  className="flex items-start gap-2"
                >
                  <Checkbox
                    id={`ai-policy-from-${answer.confirmationId}`}
                    checked={policyConfirmationIds.has(answer.confirmationId)}
                    onCheckedChange={(checked) => {
                      const next = new Set(policyConfirmationIds)
                      if (checked === true) next.add(answer.confirmationId)
                      else next.delete(answer.confirmationId)
                      setPolicyConfirmationIds(next)
                    }}
                  />
                  <label
                    htmlFor={`ai-policy-from-${answer.confirmationId}`}
                    className="text-sm"
                  >
                    {answer.text}
                    <span className="ml-1 text-muted-foreground">
                      を採点の方針に加える
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          onClick={() => onOpenChange(false)}
        >
          {firstUnanswered
            ? "あとで答える"
            : isRunning
              ? "閉じて待つ"
              : "閉じる"}
        </Button>
        {!firstUnanswered && !isRunning && (
          <Button type="button" disabled={complete.isPending} onClick={finish}>
            AI提案を画面で見る
          </Button>
        )}
      </DialogFooter>
    </DialogContent>
  )
}
