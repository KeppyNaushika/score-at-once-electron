"use client"

import { getDynamicScoreStatusConfig } from "@/components/exams/07-score-at-once/ScoringGrid/constants/scoreStatusConfig"
import { useScoringStatusColors } from "@/hooks/07-score-at-once/useScoringStatusColors"
import { SCORING_STATUS_LABELS } from "@/lib/shared/scoringStatusLabels"

import { scaleLevelColorsAt } from "../ScaleLevel/utils/scaleLevelAppearance"
import { type AiProposal, verdictLabel } from "./utils/aiProposals"

interface AiProposalChipProps {
  proposal: AiProposal
  /** 設問の類型表の類型（並び順のまま。類型方式でなければ空） */
  scaleLevels: readonly { id: string; label: string }[]
}

/**
 * 一覧の答案の採点マークの左に出す、AI提案の札（手動採点と同じ部品の上に重ねる）。
 *
 * - 「AI＋状態のアイコン＋点（または状態）」を状態の色の破線の枠で出す。類型なら類型の記号を類型の色で
 * - 未確定か確定かはマスの斜線・塗りが示す（斜線 = AI提案、塗り = 確定。手動採点と同じ色）
 * - 確認で先生が決めた扱いなら「確」を、後から直せる論点をおすすめで仮に決めた判定なら「仮」を添える
 * - 読み取りと配点理由はツールチップに出す
 */
export function AiProposalChip({ proposal, scaleLevels }: AiProposalChipProps) {
  const statusConfig = getDynamicScoreStatusConfig(useScoringStatusColors())
  const scaleOrder =
    proposal.status === "evaluated"
      ? scaleLevels.findIndex(
          (scaleLevel) => scaleLevel.id === proposal.scaleLevelId
        )
      : -1
  const scaleColors = scaleOrder >= 0 ? scaleLevelColorsAt(scaleOrder) : null
  const config = statusConfig[proposal.status]
  const Icon = config.icon
  const title = [
    `AI提案: ${verdictLabel(proposal, scaleLevels)}${proposal.decidedByConfirmation ? "（確認で決めた扱い）" : ""}${proposal.provisional ? "（仮の判定）" : ""}`,
    proposal.reading ? `読み取り: ${proposal.reading}` : "",
    proposal.reason ? `理由: ${proposal.reason}` : "",
  ]
    .filter(Boolean)
    .join("\n")

  return (
    <span
      data-testid="ai-proposal-chip"
      title={title}
      className="inline-flex items-center gap-0.5 rounded border border-dashed bg-white px-1 text-[10px] leading-4"
      style={{ borderColor: scaleColors?.text ?? config.iconStyle.color }}
    >
      <span className="text-gray-500">AI</span>
      {scaleColors && scaleOrder >= 0 ? (
        <span
          className="rounded-sm px-0.5 font-bold"
          style={{ backgroundColor: scaleColors.bg, color: scaleColors.text }}
        >
          {scaleLevels[scaleOrder].label || "（記号なし）"}
        </span>
      ) : (
        <>
          <Icon className="h-3 w-3 shrink-0" style={config.iconStyle} />
          <span className="font-medium" style={config.textStyle}>
            {proposal.partialScore === null
              ? SCORING_STATUS_LABELS[proposal.status]
              : `${proposal.partialScore}点`}
          </span>
        </>
      )}
      {proposal.decidedByConfirmation && (
        <span className="font-medium text-primary">確</span>
      )}
      {proposal.provisional && (
        <span className="text-muted-foreground">仮</span>
      )}
    </span>
  )
}
