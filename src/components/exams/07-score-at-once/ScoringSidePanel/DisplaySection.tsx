"use client"

import { PanelsTopLeft } from "lucide-react"
import { useId } from "react"

import { TinyKbd } from "@/components/common/TinyKbd"
import { useScoringAnonymity } from "@/components/exams/07-score-at-once/anonymity/ScoringAnonymityContext"
import { useKeyBindings } from "@/components/exams/07-score-at-once/hooks/useKeyBindings"
import NavigationControls from "@/components/exams/07-score-at-once/ScoringSidePanel/NavigationControls"
import type {
  AnswerSortOrder,
  LayoutDirection,
} from "@/components/exams/07-score-at-once/types"
import { Switch } from "@/components/ui/switch"
import { formatKeyForDisplay } from "@/lib/shortcutCatalog"
import type { ScoringStatus } from "@/types/scoringStatus.types"

import { ScoringStatusFilterButtons } from "./ScoringStatusFilterButtons"
import { SidePanelSection } from "./SidePanelSection"

interface DisplaySectionProps {
  gradingMode: "grid" | "individual"
  selectedAnswersCount: number
  visibleAnswersCount: number
  totalAnswersCount: number
  filterSettings: Partial<Record<ScoringStatus, boolean>>
  onToggleFilter: (filterId: string) => void
  layoutDirection: LayoutDirection
  onLayoutDirectionChange: (direction: LayoutDirection) => void
  itemsPerLine: number[]
  onItemsPerLineChange: (value: number[]) => void
  expandMargin?: number
  onExpandMarginChange?: (value: number) => void
  answerSortOrder: AnswerSortOrder
  onAnswerSortOrderChange: (order: AnswerSortOrder) => void
  isWhitenessReady: boolean
  /** 今の設問が類型評価か（評価済みの絞り込みも並べる） */
  isScaleQuestion?: boolean
  /** 生徒の名前を出しているか（試験の匿名採点の固定を反映した値） */
  showStudentNames: boolean
  /** 名前の表示と匿名の表示を切り替える */
  onToggleStudentNames: () => void
  isOpen: boolean
  onToggle: () => void
}

const SHOW_STUDENT_NAMES_SWITCH_ID = "show-student-names-switch"

/** サイドパネルの「表示」節（件数・表示フィルター・並べ方） */
export function DisplaySection({
  gradingMode,
  selectedAnswersCount,
  visibleAnswersCount,
  totalAnswersCount,
  filterSettings,
  onToggleFilter,
  layoutDirection,
  onLayoutDirectionChange,
  itemsPerLine,
  onItemsPerLineChange,
  expandMargin,
  onExpandMarginChange,
  answerSortOrder,
  onAnswerSortOrderChange,
  isWhitenessReady,
  isScaleQuestion = false,
  showStudentNames,
  onToggleStudentNames,
  isOpen,
  onToggle,
}: DisplaySectionProps) {
  const { isEnforcedForMe } = useScoringAnonymity()
  const showStudentNamesLabelId = useId()
  const { keyBindings } = useKeyBindings()
  const toggleStudentNamesKey = formatKeyForDisplay(
    keyBindings["view.toggleStudentNames"] || "N"
  )

  return (
    <SidePanelSection
      icon={PanelsTopLeft}
      title="表示"
      collapsible
      isOpen={isOpen}
      onToggle={onToggle}
      rightElement={
        gradingMode === "grid" ? (
          <div className="flex items-center gap-0.5 text-[10px] text-gray-500">
            {selectedAnswersCount > 0 && (
              <>
                <span>選択</span>
                <span className="font-medium text-blue-600">
                  {selectedAnswersCount}
                </span>
                <span className="text-gray-300">|</span>
              </>
            )}
            <span>表示</span>
            <span className="font-medium">{visibleAnswersCount}</span>
            <span className="text-gray-300">|</span>
            <span>全体</span>
            <span className="font-medium">{totalAnswersCount}</span>
          </div>
        ) : undefined
      }
    >
      <div className="space-y-3">
        {/* 名前の表示（切ると匿名で採点する） */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <label
              id={showStudentNamesLabelId}
              htmlFor={SHOW_STUDENT_NAMES_SWITCH_ID}
              className="text-xs text-gray-500"
            >
              生徒の名前を表示
            </label>
            <div className="flex items-center gap-2">
              <span className="text-[10px] text-gray-400">
                <TinyKbd>{toggleStudentNamesKey}</TinyKbd>
              </span>
              <Switch
                id={SHOW_STUDENT_NAMES_SWITCH_ID}
                aria-labelledby={showStudentNamesLabelId}
                isSelected={showStudentNames}
                isDisabled={isEnforcedForMe}
                onChange={onToggleStudentNames}
              />
            </div>
          </div>
          {isEnforcedForMe && (
            <p className="text-[10px] text-muted-foreground">
              この試験では匿名採点が固定されています
            </p>
          )}
        </div>

        {/* 表示フィルター */}
        {gradingMode === "grid" && onToggleFilter && (
          <ScoringStatusFilterButtons
            filterSettings={filterSettings}
            onToggleFilter={onToggleFilter}
            showEvaluated={isScaleQuestion}
          />
        )}

        {/* レイアウト・表示設定 */}
        <NavigationControls
          layoutDirection={layoutDirection}
          onLayoutDirectionChange={onLayoutDirectionChange}
          itemsPerRow={itemsPerLine}
          onItemsPerRowChange={onItemsPerLineChange}
          gradingMode={gradingMode}
          expandMargin={expandMargin}
          onExpandMarginChange={onExpandMarginChange}
          answerSortOrder={answerSortOrder}
          onAnswerSortOrderChange={onAnswerSortOrderChange}
          isWhitenessReady={isWhitenessReady}
        />
      </div>
    </SidePanelSection>
  )
}
