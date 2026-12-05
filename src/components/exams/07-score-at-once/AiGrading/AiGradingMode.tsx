"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Sparkles } from "lucide-react"
import { useEffect, useState } from "react"

import { Button } from "@/components/ui/button"
import type { GradingProviderId } from "@/electron-src/lib/aiGrading/providers/types"
import {
  aiGradingSessionsQuery,
  cancelAiGradingMutation,
  deleteAiGradingSessionMutation,
  subscribeAiGradingProgress,
} from "@/queries/aiGrading"
import type { QuestionAnswerRegionRow } from "@/queries/cropRegion"
import type { QuestionScoreRow } from "@/queries/scoring"
import type { AiGradingStreamProgress } from "@/types/aiGrading.types"
import type { StudentAnswerImageWithExamPageAndStudent } from "@/types/prismaExtensions"

import { AiConfirmationDialog } from "./AiConfirmationDialog"
import { AiGradingStartDialog } from "./AiGradingStartDialog"
import {
  type AiGridDisplay,
  type AiGridSelection,
  AiProposalView,
} from "./AiProposalView"
import {
  type AiGradingQuestionRow,
  phaseLabel,
  phaseOfQuestion,
} from "./utils/aiProposals"

interface AiGradingModeProps {
  examId: string
  currentUserId: string
  /** 選べる設問（並び順） */
  cropRegions: readonly QuestionAnswerRegionRow[]
  currentCropRegion: QuestionAnswerRegionRow | null | undefined
  onCropRegionChange: (cropRegion: QuestionAnswerRegionRow | null) => void
  studentAnswerImages: readonly StudentAnswerImageWithExamPageAndStudent[]
  questionScoresByCropRegionId: ReadonlyMap<string, readonly QuestionScoreRow[]>
  unlockedProviders: readonly GradingProviderId[]
  /** 一覧表示と同じ表示の設定（AI提案も同じ部品で並べる） */
  display: AiGridDisplay
  /**
   * 一覧表示と同じ答案の選択（右の採点パネルの採点ボタン・採点キーも、この選択に効く）。
   * 答案の id は StudentAnswerImage の id
   */
  selection: AiGridSelection
}

/** 確認のモーダルで見る回（「あとで答える」で閉じたら、自分で開くまで出さない） */
interface ConfirmationTarget {
  sessionId: string
  dismissed: boolean
}

/**
 * 07 の「AI採点」モード（docs/vlm-grading-design.md）。左は試験で1つの「AI採点」のタブ
 * （自分が始めた回と、その設問の状態）、中央は今開いている設問の AI提案、右は一覧表示と同じ採点パネル
 * （ScoringMainView が置く）。
 * AI採点を始めるところから AI提案ができるまではモーダルで進め、提案は中央で見る
 */
export function AiGradingMode({
  examId,
  currentUserId,
  cropRegions,
  currentCropRegion,
  onCropRegionChange,
  studentAnswerImages,
  questionScoresByCropRegionId,
  unlockedProviders,
  display,
  selection,
}: AiGradingModeProps) {
  const queryClient = useQueryClient()
  const { data: sessions = [] } = useQuery(aiGradingSessionsQuery(examId))
  const cancel = useMutation(cancelAiGradingMutation(examId))
  const deleteSession = useMutation(deleteAiGradingSessionMutation(examId))
  const [isStartOpen, setIsStartOpen] = useState(false)
  const [confirmationTarget, setConfirmationTarget] =
    useState<ConfirmationTarget | null>(null)
  const [selectedQuestionId, setSelectedQuestionId] = useState<string | null>(
    null
  )

  /** 届いている途中の返事の様子（依頼 id → 様子。DB には無く、知らせを覚えておくだけ） */
  const [streams, setStreams] = useState<
    ReadonlyMap<string, AiGradingStreamProgress>
  >(() => new Map())

  // main が設問の状態を変えたら回の一覧を取り直す。途中の返事の知らせは DB を変えないので、覚えるだけ
  useEffect(
    () =>
      subscribeAiGradingProgress((progress) => {
        const { stream } = progress
        if (stream) {
          setStreams((prev) => new Map(prev).set(stream.requestId, stream))
          return
        }
        void queryClient.invalidateQueries({
          queryKey: aiGradingSessionsQuery(examId).queryKey,
        })
      }),
    [examId, queryClient]
  )

  const cropRegionsById = new Map(
    cropRegions.map((cropRegion) => [cropRegion.id, cropRegion])
  )
  const allQuestions = sessions.flatMap((session) => session.questions)
  // 中央に出すのは、今開いている設問の AI採点（右の採点パネルで設問を移れば一緒に移る）。
  // 同じ設問に何回かあれば、タブで選んだ回、無ければ最新の回
  const questionsOfCurrent = allQuestions.filter(
    (question) => question.cropRegionId === currentCropRegion?.id
  )
  const selectedQuestion =
    questionsOfCurrent.find((question) => question.id === selectedQuestionId) ??
    questionsOfCurrent[0] ??
    null

  const confirmationSession = sessions.find(
    (session) => session.id === confirmationTarget?.sessionId
  )
  const hasUnanswered = (questions: readonly AiGradingQuestionRow[]) =>
    questions.some(
      (question) => phaseOfQuestion(question).kind === "confirming"
    )
  const hasConfirmations = (questions: readonly AiGradingQuestionRow[]) =>
    questions.some((question) => question.confirmations.length > 0)
  const isConfirmationOpen =
    confirmationTarget !== null &&
    !confirmationTarget.dismissed &&
    confirmationSession !== undefined

  const showQuestion = (question: AiGradingQuestionRow) => {
    setSelectedQuestionId(question.id)
    const cropRegion = cropRegionsById.get(question.cropRegionId)
    if (cropRegion) onCropRegionChange(cropRegion)
  }

  return (
    <div className="flex h-full min-h-0 flex-1">
      <aside
        className="flex w-80 shrink-0 flex-col border-r"
        aria-label="AI採点"
      >
        <div className="flex items-center justify-between gap-2 border-b px-3 py-2">
          <h2 className="font-semibold">AI採点</h2>
          <Button size="sm" onClick={() => setIsStartOpen(true)}>
            <Sparkles className="size-4" />
            AI採点を始める
          </Button>
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3">
          {sessions.length === 0 && (
            <p className="text-sm text-muted-foreground">
              まだ
              AI採点をしていません。「AI採点を始める」から設問を選んでください。
            </p>
          )}
          {sessions.map((session) => {
            const isRunning = session.questions.some(
              (question) => phaseOfQuestion(question).kind === "running"
            )
            return (
              <section
                key={session.id}
                className="space-y-1"
                aria-label={`${new Date(session.createdAt).toLocaleString()} の AI採点`}
              >
                <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>
                    {new Date(session.createdAt).toLocaleString()}・
                    {session.model}
                    {session.mode === "batch" ? "（バッチ）" : ""}
                  </span>
                  <span className="flex gap-1">
                    {(hasUnanswered(session.questions) ||
                      isRunning ||
                      hasConfirmations(session.questions)) && (
                      <Button
                        size="sm"
                        variant={
                          hasUnanswered(session.questions) ? "outline" : "ghost"
                        }
                        onClick={() =>
                          setConfirmationTarget({
                            sessionId: session.id,
                            dismissed: false,
                          })
                        }
                      >
                        {hasUnanswered(session.questions)
                          ? "確認に答える"
                          : isRunning
                            ? "様子を見る"
                            : "確認の履歴"}
                      </Button>
                    )}
                    {isRunning ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => cancel.mutate(session.id)}
                      >
                        止める
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => deleteSession.mutate(session.id)}
                      >
                        消す
                      </Button>
                    )}
                  </span>
                </div>
                <ul className="divide-y rounded border">
                  {session.questions.map((question) => {
                    const phase = phaseOfQuestion(question)
                    return (
                      <li key={question.id}>
                        <button
                          type="button"
                          className={`flex w-full items-center justify-between gap-2 px-2 py-1.5 text-left text-sm hover:bg-accent ${
                            selectedQuestion?.id === question.id
                              ? "bg-accent"
                              : ""
                          }`}
                          onClick={() => showQuestion(question)}
                        >
                          <span className="font-medium">
                            {question.cropRegion.label}
                          </span>
                          <span
                            className={
                              phase.kind === "failed"
                                ? "text-destructive"
                                : phase.kind === "confirming"
                                  ? "text-primary"
                                  : "text-muted-foreground"
                            }
                          >
                            {phaseLabel(phase)}
                          </span>
                        </button>
                        {phase.kind === "failed" && phase.errorMessage && (
                          <p className="px-2 pb-1.5 text-xs text-destructive">
                            {phase.errorMessage}
                          </p>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </section>
            )
          })}
        </div>
      </aside>

      <main className="min-w-0 flex-1">
        <AiProposalView
          key={selectedQuestion?.id ?? currentCropRegion?.id ?? "none"}
          examId={examId}
          currentUserId={currentUserId}
          question={selectedQuestion}
          cropRegion={
            (selectedQuestion
              ? cropRegionsById.get(selectedQuestion.cropRegionId)
              : currentCropRegion) ?? null
          }
          studentAnswerImages={studentAnswerImages}
          questionScores={
            questionScoresByCropRegionId.get(
              selectedQuestion?.cropRegionId ?? currentCropRegion?.id ?? ""
            ) ?? []
          }
          display={display}
          selection={selection}
          onOpenConfirmations={() => {
            if (!selectedQuestion) return
            setConfirmationTarget({
              sessionId: selectedQuestion.sessionId,
              dismissed: false,
            })
          }}
        />
      </main>

      <AiGradingStartDialog
        open={isStartOpen}
        onOpenChange={setIsStartOpen}
        examId={examId}
        cropRegions={cropRegions}
        initialCropRegionId={currentCropRegion?.id ?? null}
        unlockedProviders={unlockedProviders}
        onStarted={(sessionId) =>
          setConfirmationTarget({ sessionId, dismissed: false })
        }
      />
      {confirmationSession && (
        <AiConfirmationDialog
          open={isConfirmationOpen}
          onOpenChange={(open) => {
            if (!open) {
              setConfirmationTarget((target) =>
                target ? { ...target, dismissed: true } : target
              )
            }
          }}
          examId={examId}
          questions={confirmationSession.questions}
          cropRegionsById={cropRegionsById}
          studentAnswerImages={studentAnswerImages}
          streams={streams}
          costTarget={confirmationSession}
        />
      )}
    </div>
  )
}
