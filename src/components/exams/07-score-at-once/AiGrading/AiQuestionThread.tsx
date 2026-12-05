"use client"

import type { Ref } from "react"

import { formatUsd, type RunCostSummary } from "@/lib/aiUsageCost"
import type { QuestionAnswerRegionRow } from "@/queries/cropRegion"
import type { AiGradingStreamProgress } from "@/types/aiGrading.types"
import type { StudentAnswerImageWithExamPageAndStudent } from "@/types/prismaExtensions"

import { AiConfirmationTurn } from "./AiConfirmationTurn"
import { AiMethodSuggestionTurn } from "./AiMethodSuggestionTurn"
import { AiProgressBubble } from "./AiProgressBubble"
import { progressOfQuestion, summaryOfQuestion } from "./utils/aiProgress"
import { type AiGradingQuestionRow, phaseOfQuestion } from "./utils/aiProposals"

interface AiQuestionThreadProps {
  examId: string
  question: AiGradingQuestionRow
  cropRegion: QuestionAnswerRegionRow | undefined
  studentAnswerImages: readonly StudentAnswerImageWithExamPageAndStudent[]
  streams: ReadonlyMap<string, AiGradingStreamProgress>
  /** この設問の費用の概算（単価が読めていなければ null） */
  cost: RunCostSummary | null
  /** 次に答える確認の id と、そこへ巻き取る参照 */
  currentConfirmationId: string | undefined
  currentTurnRef: Ref<HTMLLIElement>
  isBusy: boolean
  onChoose: (confirmationId: string, optionId: string) => Promise<unknown>
  onOther: (confirmationId: string, otherText: string) => Promise<unknown>
  onChangeMethod: () => void
}

const aiBubbleClassName =
  "w-fit max-w-[85%] rounded-2xl bg-muted px-3 py-2 text-sm"

/**
 * 設問1つ分のやり取り（Claude Code のように、AI が何をしているかを順に伝える）:
 * 送った → 判断の様子 → 判定の概要と費用 → 採点方式の問い（提案があれば）→ 確認と先生の答え
 */
export function AiQuestionThread({
  examId,
  question,
  cropRegion,
  studentAnswerImages,
  streams,
  cost,
  currentConfirmationId,
  currentTurnRef,
  isBusy,
  onChoose,
  onOther,
  onChangeMethod,
}: AiQuestionThreadProps) {
  const phase = phaseOfQuestion(question)
  const progress = progressOfQuestion(question, streams)
  const summary = summaryOfQuestion(question)
  const judgeRequests = question.requests.filter(
    (request) => request.kind === "judge"
  )
  const sentCount = judgeRequests.reduce(
    (acc, request) => acc + request.answers.length,
    0
  )
  const isBatch = judgeRequests.some(
    (request) => request.externalBatchId !== null
  )

  return (
    <section
      className="space-y-3"
      aria-label={`${question.cropRegion.label} のやり取り`}
    >
      <p className="text-center text-xs text-muted-foreground">
        {question.cropRegion.label}
      </p>
      {judgeRequests.length > 0 && (
        <p className={aiBubbleClassName}>
          答案 {sentCount}件を一覧画像にまとめ、
          {isBatch ? "バッチに預けました" : "AI に送りました"}。
        </p>
      )}
      {progress && !progress.rejudging && (
        <AiProgressBubble
          questionLabel={question.cropRegion.label}
          progress={progress}
        />
      )}
      {phase.kind === "failed" && (
        <p className={`${aiBubbleClassName} text-destructive`}>
          判断できませんでした。{phase.errorMessage}
        </p>
      )}
      {summary && (
        <p className={aiBubbleClassName}>
          {summary.judgedCount}件を判定しました
          {summary.verdictCounts && `：${summary.verdictCounts}`}。
          {summary.confirmationCount > 0
            ? `確認したいことが ${summary.confirmationCount}件あります。`
            : "確認することはありません。"}
          {cost && (
            <span className="block text-xs text-muted-foreground">
              費用の概算 {formatUsd(cost.pricedUsd)}
              {cost.unpriced.length > 0 &&
                "（単価の無いモデルの分は含みません）"}
            </span>
          )}
        </p>
      )}
      {summary && (
        <AiMethodSuggestionTurn
          examId={examId}
          question={question}
          onChangeMethod={onChangeMethod}
        />
      )}
      <ol className="space-y-4">
        {question.confirmations.map((confirmation) => (
          <AiConfirmationTurn
            key={confirmation.id}
            listItemRef={
              confirmation.id === currentConfirmationId
                ? currentTurnRef
                : undefined
            }
            question={question}
            confirmation={confirmation}
            cropRegion={cropRegion}
            answerImageOf={(examStudentId) =>
              studentAnswerImages.find(
                (answerImage) =>
                  answerImage.examStudentId === examStudentId &&
                  answerImage.examPageId === cropRegion?.examPageId
              )
            }
            isCurrent={confirmation.id === currentConfirmationId}
            isBusy={isBusy}
            onChoose={(optionId) => onChoose(confirmation.id, optionId)}
            onOther={(otherText) => onOther(confirmation.id, otherText)}
          />
        ))}
      </ol>
      {progress?.rejudging && (
        <AiProgressBubble
          questionLabel={question.cropRegion.label}
          progress={progress}
        />
      )}
    </section>
  )
}
