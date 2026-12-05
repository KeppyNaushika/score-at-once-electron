"use client"

import { useQuery } from "@tanstack/react-query"
import { useMemo } from "react"

import { aiGradingSessionsQuery } from "@/queries/aiGrading"
import type { QuestionAnswerRegionRow } from "@/queries/cropRegion"
import type { QuestionScoreRow } from "@/queries/scoring"
import { countedStatusOf } from "@/types/rubric.types"
import { toScoringStatus } from "@/types/scoringStatus.types"

import { phaseOfQuestion, proposalsOfQuestion } from "../utils/aiProposals"

/**
 * 設問一覧の印をオレンジにする設問（自分の AI提案があるのに、自分がまだ採点していない答案の
 * ある設問。確認待ちの設問も含む）。採点のどのモード（一覧表示・個別表示・AI採点）でも同じ印を出す。
 *
 * `isAiGradingAvailable` が偽（AI採点を解放していない）なら回を読みに行かず、空を返す。
 */
export function useUnreflectedAiQuestionIds({
  examId,
  currentUserId,
  cropRegions,
  questionScoresByCropRegionId,
  isAiGradingAvailable,
}: {
  examId: string
  currentUserId: string
  /** 試験の設問（方式と合わない採点を未採点として読むのに方式を引く） */
  cropRegions: readonly QuestionAnswerRegionRow[]
  questionScoresByCropRegionId: ReadonlyMap<string, readonly QuestionScoreRow[]>
  isAiGradingAvailable: boolean
}): ReadonlySet<string> {
  const { data: sessions } = useQuery({
    ...aiGradingSessionsQuery(examId),
    enabled: isAiGradingAvailable,
  })
  return useMemo(() => {
    const unreflected = new Set<string>()
    const scoringMethodOf = new Map(
      cropRegions.map((cropRegion) => [cropRegion.id, cropRegion.scoringMethod])
    )
    ;(sessions ?? []).forEach((session) =>
      session.questions.forEach((question) => {
        const phase = phaseOfQuestion(question)
        if (phase.kind === "confirming") {
          unreflected.add(question.cropRegionId)
          return
        }
        if (phase.kind !== "proposed") return
        const ownScores = (
          questionScoresByCropRegionId.get(question.cropRegionId) ?? []
        ).filter((questionScore) => questionScore.userId === currentUserId)
        const scoringMethod =
          scoringMethodOf.get(question.cropRegionId) ?? "points"
        const hasUnscored = [...proposalsOfQuestion(question).keys()].some(
          (examStudentId) => {
            const ownScore = ownScores.find(
              (questionScore) => questionScore.examStudentId === examStudentId
            )
            return (
              countedStatusOf(
                scoringMethod,
                toScoringStatus(ownScore?.status)
              ) === "unscored"
            )
          }
        )
        if (hasUnscored) unreflected.add(question.cropRegionId)
      })
    )
    return unreflected
  }, [sessions, cropRegions, questionScoresByCropRegionId, currentUserId])
}
