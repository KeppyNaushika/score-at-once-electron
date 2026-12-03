import { useCallback, useMemo } from "react"

import { useScoringNavigation } from "@/components/exams/07-score-at-once/ScoringMain/hooks/useScoringNavigation"
import { useVisibleAnswerSelection } from "@/components/exams/07-score-at-once/ScoringMain/hooks/useVisibleAnswerSelection"
import type { LayoutDirection } from "@/components/exams/07-score-at-once/types"
import type { QuestionAnswerRegionRow } from "@/queries/cropRegion"
import type { ScoringStatus } from "@/types/scoringStatus.types"

import type { AiGridViewSettings } from "../types"
import { type FilterSource, isShownByFilter } from "../utils/aiGridFilter"
import { toAiGridItem } from "../utils/aiGridItems"
import type { ReviewedAiGradingAnswer } from "../utils/answerReview"
import { useAiGridShortcuts } from "./useAiGradingShortcuts"

interface UseAiGridSelectionOptions {
  cropRegion: QuestionAnswerRegionRow
  reviewedAnswers: ReviewedAiGradingAnswer[]
  layoutDirection: LayoutDirection
  itemsPerLine: number[]
  /** 絞り込み（設問をまたいで残すので、AI採点モードの根から受け取る） */
  viewSettings: Pick<AiGridViewSettings, "filterSettings" | "setFilterSettings">
  /**
   * 一覧をこの答案（受験者）だけに、この順で絞る（問いかけている問いの答案を確信度の低い順に
   * 見せるとき）。絞り込みと並べ方より優先する。絞らないなら null
   */
  pinnedExamStudentIds?: readonly string[] | null
  /**
   * 一覧の選択の代わりに使うもの（問いかけの自分で採点で選んでいる答案）。あれば一覧の移動と全選択は
   * これを動かす。無ければ null
   */
  selectionOverride?: {
    selectedIds: Set<string>
    select: (examStudentId: string, isSelected: boolean) => void
    replace: (examStudentIds: Iterable<string>) => void
  } | null
}

/**
 * AI採点モードの一覧の絞り込み・選択・移動（8. 採点確定と同じ作り）。
 *
 * 選択は利用者が選んだ答案だけを持ち、表示に残っているものに絞って使う。
 * 何も残らなければ先頭の答案を選んでいるものとする（一覧表示と同じ）。
 * 作業場は設問ごとに作り直されるので、ここの状態（選択）は設問1つぶん。
 * 絞り込みは設問をまたいで残すので、ここでは持たずに受け取る
 */
export function useAiGridSelection({
  cropRegion,
  reviewedAnswers,
  layoutDirection,
  itemsPerLine,
  viewSettings: { filterSettings, setFilterSettings },
  pinnedExamStudentIds = null,
  selectionOverride = null,
}: UseAiGridSelectionOptions) {
  const gridItems = useMemo(
    () =>
      reviewedAnswers.map((reviewedAnswer) =>
        toAiGridItem(reviewedAnswer, cropRegion)
      ),
    [reviewedAnswers, cropRegion]
  )
  const visibleItems = useMemo(() => {
    if (pinnedExamStudentIds) {
      const gridItemById = new Map(
        gridItems.map((gridItem) => [gridItem.id, gridItem])
      )
      return pinnedExamStudentIds.flatMap((examStudentId) => {
        const gridItem = gridItemById.get(examStudentId)
        return gridItem ? [gridItem] : []
      })
    }
    return gridItems.filter((gridItem) =>
      isShownByFilter(gridItem.reviewedAnswer, filterSettings)
    )
  }, [gridItems, filterSettings, pinnedExamStudentIds])
  const visibleIds = useMemo(
    () => visibleItems.map((gridItem) => gridItem.id),
    [visibleItems]
  )

  const {
    selectedIds,
    setSelection,
    handleSelectAnswer,
    handleSelectAll,
    getGridAnswerData,
  } = useVisibleAnswerSelection(visibleItems, visibleIds)

  const toggleFilter = useCallback(
    (source: FilterSource, status: ScoringStatus) => {
      setFilterSettings((prev) => ({
        ...prev,
        [source]: { ...prev[source], [status]: !prev[source][status] },
      }))
    },
    [setFilterSettings]
  )
  // 設問の移動は採点画面が受け持つので、ここでは一覧の中の移動だけを使う
  const { handleGridNavigation } = useScoringNavigation({
    answerSheetsLength: visibleItems.length,
    currentCropRegionId: cropRegion.id,
    setCurrentCropRegionId: () => undefined,
    selectedStudentAnswerImageIds:
      selectionOverride?.selectedIds ?? selectedIds,
    setSelectedPageImageIds: selectionOverride
      ? selectionOverride.replace
      : setSelection,
    layoutDirection,
    getGridAnswerData,
    effectiveColumns: itemsPerLine[0],
  })

  useAiGridShortcuts({
    onGridNavigation: handleGridNavigation,
    onSelectAll: selectionOverride
      ? () => selectionOverride.replace(visibleIds)
      : handleSelectAll,
    onToggleFilter: toggleFilter,
  })

  return {
    gridItems,
    visibleItems,
    visibleIds,
    selectedIds,
    setSelection,
    handleSelectAnswer,
    filterSettings,
    toggleFilter,
  }
}
