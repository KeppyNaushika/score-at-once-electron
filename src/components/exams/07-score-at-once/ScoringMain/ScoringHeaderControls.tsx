"use client"

import { PanelRightClose, PanelRightOpen, ScanLine } from "lucide-react"

import { WithTooltip } from "@/components/common/WithTooltip"
import GradingModeToggle from "@/components/exams/07-score-at-once/ScoringMain/GradingModeToggle"
import { KeyboardHelpDialog } from "@/components/exams/07-score-at-once/ScoringMain/KeyboardHelpDialog"
import type { GradingMode } from "@/components/exams/07-score-at-once/types"
import { Button } from "@/components/ui/button"

interface ScoringHeaderControlsProps {
  gradingMode: GradingMode
  onGradingModeChange: (mode: GradingMode) => void
  showKeyboardHelp: boolean
  onShowKeyboardHelpChange: (show: boolean) => void
  showSidePanel: boolean
  onShowSidePanelChange: (show: boolean) => void
  onOmrRecognitionClick?: () => void
}

export function ScoringHeaderControls({
  gradingMode,
  onGradingModeChange,
  showKeyboardHelp,
  onShowKeyboardHelpChange,
  showSidePanel,
  onShowSidePanelChange,
  onOmrRecognitionClick,
}: ScoringHeaderControlsProps) {
  return (
    <div className="flex items-center space-x-2">
      {/* 採点モード切り替え */}
      <GradingModeToggle
        mode={gradingMode}
        onModeChange={onGradingModeChange}
      />

      {/* OMR認識 */}
      {onOmrRecognitionClick && (
        <WithTooltip content="OMR自動採点">
          <Button variant="outline" size="sm" onClick={onOmrRecognitionClick}>
            <ScanLine className="mr-1 h-4 w-4" />
            OMR認識
          </Button>
        </WithTooltip>
      )}

      {/* キーボードヘルプ */}
      <KeyboardHelpDialog
        showKeyboardHelp={showKeyboardHelp}
        onShowKeyboardHelpChange={onShowKeyboardHelpChange}
      />

      {/* サイドパネル表示切り替え */}
      <Button
        variant="outline"
        size="sm"
        onClick={() => onShowSidePanelChange(!showSidePanel)}
      >
        {showSidePanel ? (
          <PanelRightClose className="h-4 w-4" />
        ) : (
          <PanelRightOpen className="h-4 w-4" />
        )}
      </Button>
    </div>
  )
}
