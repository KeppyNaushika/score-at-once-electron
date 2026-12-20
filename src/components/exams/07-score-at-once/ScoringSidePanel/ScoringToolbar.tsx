"use client"

import { Calculator, Keyboard, Mouse, Target } from "lucide-react"

import { ButtonShowingUnavailableReason } from "@/components/common/ButtonShowingUnavailableReason"
import { useKeyBindings } from "@/components/exams/07-score-at-once/hooks/useKeyBindings"
import type { ScaleQuestionState } from "@/components/exams/07-score-at-once/ScaleLevel/hooks/useScaleScoringGate"
import { ScaleLevelButtons } from "@/components/exams/07-score-at-once/ScaleLevel/ScaleLevelButtons"
import type {
  MouseBrushAction,
  ScoringOperationMode,
} from "@/components/exams/07-score-at-once/types"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { Toggle } from "@/components/ui/toggle"
import { formatKeyForDisplay } from "@/lib/shortcutCatalog"
import type {
  ClickScoringAction,
  ClickScoringConfig,
} from "@/types/clickScoring.types"
import type { ScoringStatus } from "@/types/scoringStatus.types"

import { ClickScoringSettings } from "./ClickScoringSettings"
import { GridNavigationButtons } from "./GridNavigationButtons"
import { KeyboardScoringButtons } from "./KeyboardScoringButtons"
import { MouseBrushControls } from "./MouseBrushControls"
import { ShortcutTooltip } from "./ShortcutTooltip"
import { SidePanelSection } from "./SidePanelSection"

/**
 * 操作モードの切り替えの項目。選んでいるものを主色で塗る。
 * ui の Toggle は選択中を aria-pressed と data-selected の両方で淡い灰色にするので、両方を主色で上書きする
 */
const SELECTED_PRIMARY_ITEM_CLASS_NAME =
  "flex-1 gap-1.5 rounded-md px-2.5 text-xs aria-pressed:bg-primary aria-pressed:text-primary-foreground data-selected:bg-primary data-selected:text-primary-foreground"

interface ScoringToolbarProps {
  selectedAnswersCount: number
  currentCropRegion?: {
    points: number | null
  } | null
  onScore: (status: ScoringStatus) => void
  onSelectAll?: () => void
  onSelectUnscored?: () => void
  onOpenPartialScoreModal?: () => void
  onRefreshFilter?: () => void
  partialScoreInput: string
  gradingMode?: "grid" | "individual"
  clickScoringConfig?: ClickScoringConfig
  clickScoringDebounceMs?: number
  onClickActionChange?: (
    clickCount: 2 | 3 | 4,
    action: ClickScoringAction
  ) => void
  onClickScoringDebounceMsChange?: (value: number) => void
  autoScroll?: boolean
  onAutoScrollChange?: (enabled: boolean) => void
  onGridNavigation?: (direction: string) => void
  isSectionOpen?: (sectionId: string) => boolean
  onToggleSection?: (sectionId: string) => void
  scoringOperationMode?: ScoringOperationMode
  onScoringOperationModeChange?: (mode: ScoringOperationMode) => void
  mouseBrush?: MouseBrushAction
  onMouseBrushChange?: (brush: MouseBrushAction) => void
  /** 類型のブラシが付ける類型（類型のブラシのときだけ値を持つ） */
  mouseScaleLevelId?: string | null
  /** 類型のブラシを選ぶ */
  onMouseScaleLevelSelect?: (scaleLevelId: string) => void
  visibleUnscoredCount?: number
  hiddenUnscoredCount?: number
  onBatchScoreVisibleUnscored?: (status: MouseBrushAction) => void
  /** 今の設問の類型評価。類型方式の設問では部分点・正答・誤答の代わりに類型のボタンを並べる */
  scaleQuestion?: ScaleQuestionState
  /** 選んでいる答案に類型を付ける */
  onApplyScaleLevel?: (scaleLevelId: string) => void
}

export default function ScoringToolbar({
  selectedAnswersCount,
  onScore,
  onSelectAll,
  onSelectUnscored,
  onOpenPartialScoreModal,
  onRefreshFilter,
  partialScoreInput,
  gradingMode = "grid",
  clickScoringConfig,
  clickScoringDebounceMs = 300,
  onClickActionChange,
  onClickScoringDebounceMsChange,
  autoScroll = true,
  onAutoScrollChange,
  onGridNavigation,
  isSectionOpen,
  onToggleSection,
  scoringOperationMode = "keyboard",
  onScoringOperationModeChange,
  mouseBrush = "correct",
  onMouseBrushChange,
  mouseScaleLevelId = null,
  onMouseScaleLevelSelect,
  visibleUnscoredCount = 0,
  hiddenUnscoredCount = 0,
  onBatchScoreVisibleUnscored,
  scaleQuestion,
  onApplyScaleLevel,
}: ScoringToolbarProps) {
  const { keyBindings } = useKeyBindings()
  const isScaleQuestion = scaleQuestion?.isScaleQuestion ?? false

  return (
    <SidePanelSection
      icon={Target}
      title="採点"
      collapsible={!!onToggleSection}
      isOpen={isSectionOpen?.("scoring") ?? true}
      onToggle={() => onToggleSection?.("scoring")}
      badge={selectedAnswersCount > 0 ? `${selectedAnswersCount}件` : undefined}
      rightElement={
        partialScoreInput ? (
          <Badge
            variant="outline"
            className="border-yellow-300 bg-yellow-50 text-xs"
          >
            入力中: {partialScoreInput}
            {partialScoreInput.endsWith(".") ? "●" : ""}
          </Badge>
        ) : undefined
      }
    >
      <div className="space-y-3">
        {/* モード切替トグル（グリッドモードのみ） */}
        {gradingMode === "grid" && onScoringOperationModeChange && (
          // 採点画面はキーボード優先。Tab で1つずつ辿れる並びを保つため、矢印キーで移る ToggleGroup（ToggleButtonGroup）は使わず、Toggle を並べる
          <div
            role="group"
            aria-label="採点操作モード"
            className="flex w-full items-center gap-1 rounded-md border border-gray-200 p-0.5"
          >
            <Toggle
              size="sm"
              isSelected={scoringOperationMode === "keyboard"}
              // 選択中のものをもう一度押しても外さない（どちらかが必ず選ばれている）
              onChange={(isSelected) => {
                if (isSelected) onScoringOperationModeChange("keyboard")
              }}
              className={SELECTED_PRIMARY_ITEM_CLASS_NAME}
            >
              <Keyboard className="h-3.5 w-3.5" />
              キーボード
            </Toggle>
            <Toggle
              size="sm"
              isSelected={scoringOperationMode === "mouse"}
              onChange={(isSelected) => {
                if (isSelected) onScoringOperationModeChange("mouse")
              }}
              className={SELECTED_PRIMARY_ITEM_CLASS_NAME}
            >
              <Mouse className="h-3.5 w-3.5" />
              マウス
            </Toggle>
          </div>
        )}

        {/* 類型方式の設問の類型（キーボード・マウス共通。部分点は持たない） */}
        {scaleQuestion?.isScaleQuestion && onApplyScaleLevel && (
          <ScaleLevelButtons
            scaleLevels={scaleQuestion.scaleLevels}
            isScaleLevelsLoading={scaleQuestion.isScaleLevelsLoading}
            unavailableReason={
              selectedAnswersCount === 0 ? "採点する答案を選んでください" : null
            }
            onApplyScaleLevel={onApplyScaleLevel}
          />
        )}

        {/* 部分点入力モーダルを開くボタン（キーボード・マウス共通） */}
        {onOpenPartialScoreModal && !isScaleQuestion && (
          <ShortcutTooltip
            description="選択中の答案に部分点を入力"
            keys={[
              `${formatKeyForDisplay(keyBindings["scoring.openPartialWith0"])}〜${formatKeyForDisplay(keyBindings["scoring.openPartialWith9"])}`,
            ]}
          >
            {/* 答案を選んでいないときも押せるままにし、押したら理由を出す（採点のボタンと同じ） */}
            <ButtonShowingUnavailableReason
              unavailableReason={
                selectedAnswersCount === 0
                  ? "採点する答案を選んでください"
                  : null
              }
              variant="outline"
              size="sm"
              className="w-full text-xs"
              onPress={onOpenPartialScoreModal}
            >
              <Calculator className="mr-1 h-3.5 w-3.5" />
              部分点入力
            </ButtonShowingUnavailableReason>
          </ShortcutTooltip>
        )}

        {/* マウスモード用UI（グリッドモードのみ） */}
        {scoringOperationMode === "mouse" && gradingMode === "grid" && (
          <>
            <MouseBrushControls
              mouseBrush={mouseBrush}
              onMouseBrushChange={onMouseBrushChange}
              mouseScaleLevelId={mouseScaleLevelId}
              onMouseScaleLevelSelect={onMouseScaleLevelSelect}
              scaleQuestion={scaleQuestion}
              visibleUnscoredCount={visibleUnscoredCount}
              hiddenUnscoredCount={hiddenUnscoredCount}
              onBatchScoreVisibleUnscored={onBatchScoreVisibleUnscored}
            />

            {/* フィルタ更新 */}
            {onRefreshFilter && (
              <Button
                variant="outline"
                size="sm"
                className="w-full text-xs"
                onPress={onRefreshFilter}
              >
                表示フィルターに合わせて表示を更新
              </Button>
            )}

            {/* クリックで採点（ダブル以上） */}
            {gradingMode === "grid" &&
              clickScoringConfig &&
              onClickActionChange && (
                <ClickScoringSettings
                  clickScoringConfig={clickScoringConfig}
                  onClickActionChange={onClickActionChange}
                />
              )}
          </>
        )}

        {/* キーボードモード用UI（キーボードモードまたは個別表示時） */}
        {(scoringOperationMode === "keyboard" ||
          gradingMode === "individual") && (
          <>
            <KeyboardScoringButtons
              selectedAnswersCount={selectedAnswersCount}
              onScore={onScore}
              isScaleQuestion={isScaleQuestion}
            />

            {/* 選択操作 */}
            {gradingMode === "grid" && (
              <div className="space-y-1">
                {onSelectUnscored && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full text-xs"
                    onPress={onSelectUnscored}
                  >
                    未採点の生徒答案を全て選択
                  </Button>
                )}
                {onSelectAll && (
                  <ShortcutTooltip
                    description="表示中の答案を全て選択"
                    keys={[
                      formatKeyForDisplay(keyBindings["selection.selectAll"]),
                    ]}
                  >
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full text-xs"
                      onPress={onSelectAll}
                    >
                      表示されている生徒答案を全て選択
                    </Button>
                  </ShortcutTooltip>
                )}
                {onRefreshFilter && (
                  <ShortcutTooltip
                    description="フィルターを再適用"
                    keys={[formatKeyForDisplay(keyBindings["filter.refresh"])]}
                  >
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full text-xs"
                      onPress={onRefreshFilter}
                    >
                      表示フィルターに合わせて表示を更新
                    </Button>
                  </ShortcutTooltip>
                )}
              </div>
            )}

            {/* クリックで採点 */}
            {gradingMode === "grid" &&
              clickScoringConfig &&
              onClickActionChange && (
                <ClickScoringSettings
                  clickScoringConfig={clickScoringConfig}
                  onClickActionChange={onClickActionChange}
                  clickScoringDebounceMs={clickScoringDebounceMs}
                  onClickScoringDebounceMsChange={
                    onClickScoringDebounceMsChange
                  }
                />
              )}
          </>
        )}

        {/* 自動スクロール（共通） */}
        {gradingMode === "grid" && onAutoScrollChange && (
          <div className="flex items-center justify-between">
            <span className="text-xs text-gray-500">自動スクロール</span>
            <Switch
              aria-label="自動スクロール"
              isSelected={autoScroll}
              onChange={onAutoScrollChange}
            />
          </div>
        )}

        {/* WASD移動（キーボードモードのみ） */}
        {scoringOperationMode === "keyboard" &&
          gradingMode === "grid" &&
          onGridNavigation && (
            <GridNavigationButtons onGridNavigation={onGridNavigation} />
          )}
      </div>
    </SidePanelSection>
  )
}
