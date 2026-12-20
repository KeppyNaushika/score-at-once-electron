"use client"

import { useMutation } from "@tanstack/react-query"
import { useMemo, useState } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { toAppImageUrl } from "@/lib/appImageUrl"
import { adoptAiGradingMutation } from "@/queries/aiGrading"
import type { QuestionAnswerRegionRow } from "@/queries/cropRegion"
import type { QuestionScoreRow } from "@/queries/scoring"
import type { StudentAnswerImageWithExamPageAndStudent } from "@/types/prismaExtensions"
import { countedStatusOf } from "@/types/rubric.types"
import { toScoringStatus } from "@/types/scoringStatus.types"

import type { ScaleCellAppearance } from "../ScaleLevel/utils/scaleLevelAppearance"
import { scaleLevelColorsAt } from "../ScaleLevel/utils/scaleLevelAppearance"
import AnswerGridView from "../ScoringGrid/AnswerGridView"
import type { GridAnswerItem } from "../ScoringGrid/types"
import type { LayoutDirection, MasterGridItem, ScoringData } from "../types"
import { AiMethodSuggestion } from "./AiMethodSuggestion"
import { AiProposalChip } from "./AiProposalChip"
import {
  type AiGradingQuestionRow,
  type AiProposal,
  phaseOfQuestion,
  proposalsOfQuestion,
  verdictLabel,
} from "./utils/aiProposals"

/** 一覧表示と同じ表示の設定（07 の一覧表示から受け取る） */
export interface AiGridDisplay {
  layoutDirection: LayoutDirection
  itemsPerLine: number[]
  expandMargin: number
  autoScroll: boolean
  showStudentNames: boolean
  annotationRefreshKey: number
  pageSize?: string
  /** 類型方式の設問のマスの見せ方（一覧表示と同じ） */
  scaleAppearanceOf?: (answer: GridAnswerItem) => ScaleCellAppearance | null
}

interface AiProposalViewProps {
  examId: string
  currentUserId: string
  /** 今開いている設問の AI採点（まだ AI採点していなければ null。そのときも答案は並べる） */
  question: AiGradingQuestionRow | null
  cropRegion: QuestionAnswerRegionRow | null
  studentAnswerImages: readonly StudentAnswerImageWithExamPageAndStudent[]
  /** その設問の採点行（全員分。自分の採点はここから読む） */
  questionScores: readonly QuestionScoreRow[]
  display: AiGridDisplay
  onOpenConfirmations: () => void
  selection: AiGridSelection
}

/**
 * 一覧表示と同じ答案の選択（答案の id は StudentAnswerImage の id）。右の採点パネルの採点ボタンと
 * 採点キー（既定は q e f j o p u。利用者の割り当てに従う）も、この選択に効く
 */
export interface AiGridSelection {
  selectedIds: Set<string>
  onSelect: (answerId: string, isSelected: boolean) => void
  onReplace: (answerIds: string[]) => void
}

/** 見せる答案の絞り込み */
type ProposalFilter = "all" | "confirmed" | "unscored"

/** 表示順の無い受験者を末尾へ送るための値（一覧表示と同じ） */
const NO_CUSTOM_ORDER = 999999

/**
 * 選んだ設問の AI提案。**一覧表示と同じ部品・同じ表示の設定**で答案を並べ（先頭に模範解答、
 * マスの塗りは自分の採点）、AI提案は自分が未採点のマスに状態の色の斜線で重ね、採点マークの左に札を出す
 * （AI採点と手動採点を地続きに見せる）。選んだ答案の読み取りと配点理由は上に出す。
 * 「採点に反映する」で、自分がまだ採点していない答案に AI提案を自分の採点として書く。
 * 選択は一覧表示と同じなので、答案を選んで右の採点パネルのボタンや採点キーで直接採点できる
 */
export function AiProposalView({
  examId,
  currentUserId,
  question,
  cropRegion,
  studentAnswerImages,
  questionScores,
  display,
  onOpenConfirmations,
  selection,
}: AiProposalViewProps) {
  const adopt = useMutation(adoptAiGradingMutation(examId))
  const [filter, setFilter] = useState<ProposalFilter>("all")
  const selectedIds = selection.selectedIds
  const phase = question ? phaseOfQuestion(question) : null
  const proposals = useMemo(
    () =>
      question ? proposalsOfQuestion(question) : new Map<string, AiProposal>(),
    [question]
  )
  const scaleLevels = question?.cropRegion.scoreScale?.levels ?? []
  const scoringMethod =
    question?.cropRegion.scoringMethod ?? cropRegion?.scoringMethod ?? "points"

  /**
   * 答案のマス（一覧表示と同じ形。塗りと点は自分の採点）。AI に送らなかった答案も並べる
   * （手動採点の一覧と同じ答案が並び、AI提案のある答案にだけ札と斜線が付く）
   */
  const items = useMemo((): ScoringData[] => {
    if (!cropRegion) return []
    return studentAnswerImages
      .filter((answerImage) => answerImage.examPageId === cropRegion.examPageId)
      .map((answerImage) => {
        const ownScore = questionScores.find(
          (questionScore) =>
            questionScore.userId === currentUserId &&
            questionScore.examStudentId === answerImage.examStudentId
        )
        const status = countedStatusOf(
          scoringMethod,
          toScoringStatus(ownScore?.status)
        )
        const { student } = answerImage.examStudent
        return {
          id: answerImage.id,
          examStudentId: answerImage.examStudentId,
          studentName: `${student.lastName} ${student.firstName}`,
          imageUrl: toAppImageUrl(answerImage.imagePath),
          currentScore:
            status !== "unscored" && ownScore?.partialScore != null
              ? Number(ownScore.partialScore)
              : undefined,
          maxScore: cropRegion.points ?? 0,
          status,
          questionRegion: cropRegion,
          customOrder: answerImage.examStudent.customOrder ?? NO_CUSTOM_ORDER,
        }
      })
  }, [
    cropRegion,
    studentAnswerImages,
    questionScores,
    currentUserId,
    scoringMethod,
  ])
  const itemById = useMemo(
    () => new Map(items.map((item) => [item.id, item])),
    [items]
  )
  const visibleIds = items
    .filter((item) =>
      filter === "confirmed"
        ? proposals.get(item.examStudentId)?.decidedByConfirmation
        : filter === "unscored"
          ? item.status === "unscored"
          : true
    )
    .map((item) => item.id)
  const adoptable = items.filter(
    (item) => item.status === "unscored" && proposals.has(item.examStudentId)
  )
  const masterItem: MasterGridItem | null = cropRegion
    ? {
        id: `master-${cropRegion.id}`,
        examStudentId: "MASTER",
        studentName: "模範解答",
        imageUrl: cropRegion.examPage.imagePath
          ? toAppImageUrl(cropRegion.examPage.imagePath)
          : "",
        maxScore: cropRegion.points ?? 0,
        status: "master",
        questionRegion: cropRegion,
        customOrder: -1,
        isMaster: true,
      }
    : null
  const proposalOf = (answer: GridAnswerItem) =>
    "isMaster" in answer ? undefined : proposals.get(answer.examStudentId)
  const [firstSelectedId] = selectedIds
  // 読み取りと理由は、1件だけを選んでいるときに出す
  const selectedItem =
    selectedIds.size === 1 && firstSelectedId
      ? itemById.get(firstSelectedId)
      : undefined
  const selectedProposal = selectedItem
    ? proposals.get(selectedItem.examStudentId)
    : undefined

  const adoptProposals = () => {
    if (!question) return
    const scores = adoptable.flatMap((item) => {
      const proposal = proposals.get(item.examStudentId)
      return proposal
        ? [
            {
              examStudentId: item.examStudentId,
              status: proposal.status,
              partialScore:
                proposal.status === "partial" ? proposal.partialScore : null,
              scaleLevelId:
                proposal.status === "evaluated" ? proposal.scaleLevelId : null,
            },
          ]
        : []
    })
    adopt.mutate(
      { questionId: question.id, scores },
      {
        onSuccess: () =>
          toast.success(`${scores.length}件に AI提案を反映しました`),
      }
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 space-y-1 border-b px-4 py-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div
            className="flex gap-1 text-sm"
            role="group"
            aria-label="見せる答案"
          >
            {(
              [
                ["all", "すべて"],
                ["confirmed", "確認で決めた"],
                ["unscored", "未採点"],
              ] as const
            )
              .filter(([value]) => question !== null || value !== "confirmed")
              .map(([value, label]) => (
                <Button
                  key={value}
                  size="sm"
                  variant={filter === value ? "secondary" : "ghost"}
                  aria-pressed={filter === value}
                  onPress={() => setFilter(value)}
                >
                  {label}
                </Button>
              ))}
          </div>
          {question && phase && (
            <div className="flex items-center gap-2">
              <AiMethodSuggestion examId={examId} question={question} />
              {phase.kind === "running" && (
                <Spinner
                  className="size-4 text-muted-foreground"
                  aria-label="AI が判断中"
                />
              )}
              {phase.kind === "confirming" && (
                <Button
                  size="sm"
                  variant="outline"
                  onPress={onOpenConfirmations}
                >
                  {phase.unansweredCount > 0
                    ? "確認に答える"
                    : "確認を完了する"}
                  {phase.unansweredCount > 0 && (
                    <span className="rounded-full bg-primary px-1.5 text-[10px] text-primary-foreground">
                      {phase.unansweredCount}
                    </span>
                  )}
                </Button>
              )}
              <Button
                size="sm"
                isDisabled={
                  adoptable.length === 0 ||
                  phase.kind === "confirming" ||
                  phase.kind === "running" ||
                  adopt.isPending
                }
                onPress={adoptProposals}
                aria-label={`自分が未採点の ${adoptable.length}件に AI提案を反映する`}
              >
                採点に反映する
                <span className="rounded-full bg-primary-foreground/20 px-1.5 text-[10px]">
                  {adoptable.length}
                </span>
              </Button>
            </div>
          )}
        </div>
        {phase?.kind === "failed" && (
          <p className="text-sm text-destructive">{phase.errorMessage}</p>
        )}
        {selectedProposal && (
          <p className="text-xs" data-testid="ai-proposal-detail">
            <span className="font-medium">
              {verdictLabel(selectedProposal, scaleLevels)}
            </span>
            {selectedProposal.reading && (
              <span className="text-muted-foreground">
                {" "}
                「{selectedProposal.reading}」
              </span>
            )}
            {selectedProposal.reason && <span> {selectedProposal.reason}</span>}
          </p>
        )}
      </div>

      {cropRegion && masterItem ? (
        <div className="min-h-0 flex-1">
          <AnswerGridView
            allScoringData={items}
            masterAnswerData={masterItem}
            filteredScoringDataIds={visibleIds}
            selectedScoringDataIds={selectedIds}
            onScoringDataSelect={selection.onSelect}
            onScoringDataReplace={selection.onReplace}
            layoutDirection={display.layoutDirection}
            itemsPerRow={display.itemsPerLine}
            autoScroll={display.autoScroll}
            showStudentNames={display.showStudentNames}
            expandMargin={display.expandMargin}
            currentCropRegion={cropRegion}
            currentUserId={currentUserId}
            annotationRefreshKey={display.annotationRefreshKey}
            pageSize={display.pageSize}
            scaleAppearanceOf={display.scaleAppearanceOf}
            proposalStatusOf={(answer) => proposalOf(answer)?.status ?? null}
            hatchColorOf={(answer) => {
              const proposal = proposalOf(answer)
              if (proposal?.status !== "evaluated") return null
              const order = scaleLevels.findIndex(
                (scaleLevel) => scaleLevel.id === proposal.scaleLevelId
              )
              return order === -1 ? null : scaleLevelColorsAt(order).text
            }}
            renderBeforeStatusMark={(answer) => {
              const proposal = proposalOf(answer)
              return proposal ? (
                <AiProposalChip proposal={proposal} scaleLevels={scaleLevels} />
              ) : null
            }}
            className="p-4"
          />
        </div>
      ) : (
        <p className="p-6 text-sm text-muted-foreground">
          この設問は今の採点の範囲にありません。
        </p>
      )}
    </div>
  )
}
