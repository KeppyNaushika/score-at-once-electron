"use client"

import {
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CircleCheckBig,
  FileText,
} from "lucide-react"
import type { ReactElement } from "react"

import { TooltipTriggerIgnoringRestoredFocus } from "@/components/common/TooltipTriggerIgnoringRestoredFocus"
import { useKeyBindings } from "@/components/exams/07-score-at-once/hooks/useKeyBindings"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Tooltip } from "@/components/ui/tooltip"
import { formatKeyForDisplay } from "@/lib/shortcutCatalog"
import type { QuestionAnswerRegionRow } from "@/queries/cropRegion"

import { ShortcutTooltip } from "./ShortcutTooltip"
import { SidePanelSection } from "./SidePanelSection"

/** 設問ごとの採点の進み具合 */
interface QuestionProgressCounts {
  totalAnswers: number
  gradedAnswers: number
  percentage: number
}

/** 設問ボタン右上の印の種類 */
type QuestionBadgeKind = "none" | "inProgress" | "unreflectedAi" | "completed"

/**
 * 設問ボタン右上の印を決める。弱い順に 無印 < 緑の丸（採点中） < オレンジの丸（AI の判定が
 * 未反映） < 緑のチェック（採点済み）で、強いほうを出す。
 *
 * 完了・着手は件数で見る（`percentage` は四捨五入なので、200件中199件で 100% になり、
 * 1件で 0% になる）。
 */
function questionBadgeKindOf(
  progress: QuestionProgressCounts | undefined,
  hasUnreflectedAi: boolean
): QuestionBadgeKind {
  if (
    progress &&
    progress.totalAnswers > 0 &&
    progress.gradedAnswers >= progress.totalAnswers
  ) {
    return "completed"
  }
  if (hasUnreflectedAi) return "unreflectedAi"
  if (progress && progress.gradedAnswers > 0) return "inProgress"
  return "none"
}

/** 右上の印が表す状態の読み上げ（無印は言わない） */
const QUESTION_BADGE_SPOKEN_LABELS: Record<QuestionBadgeKind, string> = {
  none: "",
  inProgress: "採点中",
  unreflectedAi: "AI の判定が未反映",
  completed: "採点済み",
}

/**
 * 前・次の設問へ移るボタンのツールチップ（割り当てたキーを添える）。
 * キーの割り当ては、ツールチップを付ける（移れる）ときだけ引く
 */
function QuestionStepShortcutTooltip({
  commandId,
  description,
  children,
}: {
  commandId: "navigation.prevQuestion" | "navigation.nextQuestion"
  description: string
  children: ReactElement
}) {
  const { keyBindings } = useKeyBindings()
  return (
    <ShortcutTooltip
      description={description}
      keys={[formatKeyForDisplay(keyBindings[commandId])]}
    >
      {children}
    </ShortcutTooltip>
  )
}

interface QuestionNavigatorProps {
  questionRegions: QuestionAnswerRegionRow[]
  currentCropRegion?: QuestionAnswerRegionRow | null
  onCropRegionChange: (cropRegion: QuestionAnswerRegionRow | null) => void
  onPrevQuestion: () => void
  onNextQuestion: () => void
  questionProgress?: {
    [questionId: string]: QuestionProgressCounts
  }
  collapsible?: boolean
  isOpen?: boolean
  onToggle?: () => void
  /** 採点担当により設問が絞られている（見えない設問がある理由を伝える） */
  isFilteredByAssignment?: boolean
  /**
   * AI の判定があるのに自分がまだ採点していない答案のある設問。
   * 右上の丸をオレンジにする（採点済みのチェックが優先）
   */
  unreflectedAiQuestionIds?: ReadonlySet<string>
}

export default function QuestionNavigator({
  questionRegions,
  currentCropRegion,
  onCropRegionChange,
  onPrevQuestion,
  onNextQuestion,
  questionProgress,
  collapsible = false,
  isOpen = true,
  onToggle,
  isFilteredByAssignment = false,
  unreflectedAiQuestionIds,
}: QuestionNavigatorProps) {
  const currentIndex = currentCropRegion
    ? questionRegions.findIndex(
        (question) => question.id === currentCropRegion.id
      )
    : -1
  const isPrevQuestionDisabled = currentIndex === 0 || currentIndex === -1
  const isNextQuestionDisabled =
    currentIndex === questionRegions.length - 1 || currentIndex === -1
  const prevQuestionButton = (
    <Button
      variant="outline"
      size="sm"
      aria-label="前の設問に移動"
      onPress={onPrevQuestion}
      isDisabled={isPrevQuestionDisabled}
    >
      <ChevronLeft className="h-4 w-4" />
    </Button>
  )
  const nextQuestionButton = (
    <Button
      variant="outline"
      size="sm"
      aria-label="次の設問に移動"
      onPress={onNextQuestion}
      isDisabled={isNextQuestionDisabled}
    >
      <ChevronRight className="h-4 w-4" />
    </Button>
  )

  // 0/0の設問を特定
  const zeroProgressQuestions = Object.entries(questionProgress || {}).filter(
    ([_, progress]) =>
      progress.totalAnswers === 0 && progress.gradedAnswers === 0
  )

  if (zeroProgressQuestions.length > 0) {
    console.warn(
      "🚨 QuestionNavigator: 0/0 progress questions:",
      zeroProgressQuestions.map(([id, progress]) => {
        const region = questionRegions.find(
          (questionRegion) => questionRegion.id === id
        )
        return {
          questionId: id,
          questionLabel: region?.label || "Unknown",
          ...progress,
        }
      })
    )
  }
  return (
    <SidePanelSection
      icon={FileText}
      title="設問"
      collapsible={collapsible}
      isOpen={isOpen}
      onToggle={onToggle}
    >
      {isFilteredByAssignment && (
        <div className="mb-2 rounded bg-blue-50 px-2 py-1 text-[10px] text-blue-700">
          自分が担当する設問のみ表示しています
        </div>
      )}

      {/* ナビゲーション: [前] [設問プルダウン] [次] */}
      <div className="flex items-center gap-2">
        {/* 端の設問で押せない間はフォーカスできず、ツールチップの付け先にできない（react-aria が
            警告する）。端にいることは見れば分かるので、その間は包まない */}
        {isPrevQuestionDisabled ? (
          prevQuestionButton
        ) : (
          <QuestionStepShortcutTooltip
            commandId="navigation.prevQuestion"
            description="前の設問に移動"
          >
            {prevQuestionButton}
          </QuestionStepShortcutTooltip>
        )}

        <Select
          aria-label="設問"
          placeholder="設問を選択"
          className="flex-1"
          value={currentCropRegion?.id ?? null}
          onChange={(key) => {
            const selectedRegion =
              questionRegions.find((question) => question.id === key) || null
            onCropRegionChange(selectedRegion)
          }}
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {questionRegions.map((question, _index) => {
              const progress = questionProgress?.[question.id]
              return (
                <SelectItem
                  key={question.id}
                  id={question.id}
                  textValue={String(question.label || question.orderIndex || 1)}
                  className="flex items-center justify-between"
                >
                  <div className="flex items-center gap-2">
                    <span>{question.label || question.orderIndex || 1}</span>
                    <Badge variant="outline" className="text-xs">
                      {question.points || 0}点
                    </Badge>
                  </div>
                  {progress && (
                    <div className="ml-auto flex items-center gap-1">
                      {progress.percentage === 100 ? (
                        <CircleCheckBig className="h-3 w-3 text-green-500" />
                      ) : progress.percentage > 0 ? (
                        <CircleAlert className="h-3 w-3 text-yellow-500" />
                      ) : null}
                      <span className="text-xs text-gray-500">
                        {progress.gradedAnswers}/{progress.totalAnswers}
                      </span>
                    </div>
                  )}
                </SelectItem>
              )
            })}
          </SelectContent>
        </Select>

        {isNextQuestionDisabled ? (
          nextQuestionButton
        ) : (
          <QuestionStepShortcutTooltip
            commandId="navigation.nextQuestion"
            description="次の設問に移動"
          >
            {nextQuestionButton}
          </QuestionStepShortcutTooltip>
        )}
      </div>

      {/* 設問一覧（サムネイル表示） */}
      <div className="mt-3 border-t border-gray-100 pt-3">
        <div className="mb-2 text-xs text-gray-500">
          設問一覧（クリックで移動）
        </div>
        <div className="flex flex-wrap gap-2">
          {questionRegions.map((question, _index) => {
            const progress = questionProgress?.[question.id]
            const isActive = question.id === currentCropRegion?.id
            const hasUnreflectedAi =
              unreflectedAiQuestionIds?.has(question.id) ?? false
            const badgeKind = questionBadgeKindOf(progress, hasUnreflectedAi)
            const questionLabel = question.label || question.orderIndex || 1
            // 右上の丸は読み上げられないので、状態はボタンの名前に入れる
            const buttonLabel = [
              questionLabel,
              `${question.points || 0}点`,
              QUESTION_BADGE_SPOKEN_LABELS[badgeKind],
            ]
              .filter((labelPart) => labelPart !== "")
              .join(" ")
            return (
              <TooltipTriggerIgnoringRestoredFocus
                key={question.id}
                delay={300}
              >
                <Button
                  variant={isActive ? "default" : "outline"}
                  size="sm"
                  className={`relative h-8 px-2 ${
                    isActive ? "" : "hover:bg-gray-50"
                  }`}
                  aria-label={buttonLabel}
                  onPress={() => onCropRegionChange(question)}
                >
                  <span className="text-xs">{questionLabel}</span>
                  {badgeKind === "completed" && (
                    <div
                      className="absolute -top-1 -right-1 flex h-3 w-3 items-center justify-center rounded-full bg-green-500"
                      aria-hidden="true"
                    >
                      <CircleCheckBig className="h-2 w-2 text-white" />
                    </div>
                  )}
                  {badgeKind === "unreflectedAi" && (
                    <div
                      className="absolute -top-1 -right-1 h-3 w-3 rounded-full bg-orange-500"
                      aria-hidden="true"
                    />
                  )}
                  {badgeKind === "inProgress" && (
                    <div
                      className="absolute -top-1 -right-1 h-3 w-3 rounded-full bg-green-500"
                      aria-hidden="true"
                    />
                  )}
                </Button>
                <Tooltip>
                  <div className="text-center">
                    <div className="font-medium">{questionLabel}</div>
                    <div className="text-xs text-gray-400">
                      {question.points || 0}点
                    </div>
                    {progress && (
                      <div className="mt-1 text-xs text-gray-400">
                        進捗: {progress.percentage}%
                      </div>
                    )}
                    {hasUnreflectedAi && (
                      <div className="mt-1 text-xs text-orange-400">
                        AI の判定が未反映の未採点あり
                      </div>
                    )}
                  </div>
                </Tooltip>
              </TooltipTriggerIgnoringRestoredFocus>
            )
          })}
        </div>
      </div>
    </SidePanelSection>
  )
}
