"use client"

import {
  VegaNonReactAriaTable,
  VegaNonReactAriaTableBody,
  VegaNonReactAriaTableCell,
  VegaNonReactAriaTableHead,
  VegaNonReactAriaTableHeader,
  VegaNonReactAriaTableRow,
} from "@/components/common/VegaNonReactAriaTable"
import {
  formatUsd,
  MISSING_PRICE_LABELS,
  type RunCostSummary,
  totalTokenCount,
} from "@/lib/aiUsageCost"

import type {
  ExamUsage,
  ModelUsage,
  MonthlyUsage,
} from "../utils/aiUsageBreakdown"

/** 金額の欄。単価の無い実行が混じれば、合計に入れていないことを添える */
function CostCell({ summary }: { summary: RunCostSummary }) {
  const hasPriced = summary.unpriced.length === 0 || summary.pricedUsd > 0
  return (
    <VegaNonReactAriaTableCell className="text-right tabular-nums">
      {hasPriced ? formatUsd(summary.pricedUsd) : "—"}
      {summary.unpriced.length > 0 && (
        <div className="text-[10px] text-muted-foreground">
          {[
            ...new Set(
              summary.unpriced.map(
                (unpriced) => MISSING_PRICE_LABELS[unpriced.missing]
              )
            ),
          ].join("・")}
          の分を除く
        </div>
      )}
    </VegaNonReactAriaTableCell>
  )
}

/** トークン数の4つの欄と合計 */
function TokenCells({ summary }: { summary: RunCostSummary }) {
  return (
    <>
      <VegaNonReactAriaTableCell className="text-right tabular-nums">
        {summary.usage.inputTokens.toLocaleString()}
      </VegaNonReactAriaTableCell>
      <VegaNonReactAriaTableCell className="text-right tabular-nums">
        {summary.usage.outputTokens.toLocaleString()}
      </VegaNonReactAriaTableCell>
      <VegaNonReactAriaTableCell className="text-right tabular-nums">
        {summary.usage.cacheReadTokens.toLocaleString()}
      </VegaNonReactAriaTableCell>
      <VegaNonReactAriaTableCell className="text-right tabular-nums">
        {summary.usage.cacheWriteTokens.toLocaleString()}
      </VegaNonReactAriaTableCell>
      <VegaNonReactAriaTableCell className="text-right font-medium tabular-nums">
        {totalTokenCount(summary.usage).toLocaleString()}
      </VegaNonReactAriaTableCell>
    </>
  )
}

function TokenHeads() {
  return (
    <>
      <VegaNonReactAriaTableHead className="text-right">
        入力
      </VegaNonReactAriaTableHead>
      <VegaNonReactAriaTableHead className="text-right">
        出力
      </VegaNonReactAriaTableHead>
      <VegaNonReactAriaTableHead className="text-right">
        キャッシュ読み
      </VegaNonReactAriaTableHead>
      <VegaNonReactAriaTableHead className="text-right">
        キャッシュ書き
      </VegaNonReactAriaTableHead>
      <VegaNonReactAriaTableHead className="text-right">
        合計
      </VegaNonReactAriaTableHead>
      <VegaNonReactAriaTableHead className="text-right">
        金額（概算）
      </VegaNonReactAriaTableHead>
    </>
  )
}

/** 月ごとの表（新しい月が上） */
export function MonthlyUsageTable({
  monthlyUsages,
}: {
  monthlyUsages: readonly MonthlyUsage[]
}) {
  return (
    <VegaNonReactAriaTable aria-label="月ごとの使用トークン">
      <VegaNonReactAriaTableHeader>
        <VegaNonReactAriaTableRow>
          <VegaNonReactAriaTableHead>月</VegaNonReactAriaTableHead>
          <VegaNonReactAriaTableHead className="text-right">
            実行
          </VegaNonReactAriaTableHead>
          <TokenHeads />
        </VegaNonReactAriaTableRow>
      </VegaNonReactAriaTableHeader>
      <VegaNonReactAriaTableBody>
        {[...monthlyUsages].reverse().map((monthlyUsage) => (
          <VegaNonReactAriaTableRow key={monthlyUsage.monthKey}>
            <VegaNonReactAriaTableCell className="tabular-nums">
              {monthlyUsage.monthKey.replace("-", "/")}
            </VegaNonReactAriaTableCell>
            <VegaNonReactAriaTableCell className="text-right tabular-nums">
              {monthlyUsage.runCount}
            </VegaNonReactAriaTableCell>
            <TokenCells summary={monthlyUsage} />
            <CostCell summary={monthlyUsage} />
          </VegaNonReactAriaTableRow>
        ))}
      </VegaNonReactAriaTableBody>
    </VegaNonReactAriaTable>
  )
}

/** 試験ごとの表（使用トークンの多い順） */
export function ExamUsageTable({
  examUsages,
}: {
  examUsages: readonly ExamUsage[]
}) {
  return (
    <VegaNonReactAriaTable aria-label="試験ごとの使用トークン">
      <VegaNonReactAriaTableHeader>
        <VegaNonReactAriaTableRow>
          <VegaNonReactAriaTableHead>試験</VegaNonReactAriaTableHead>
          <VegaNonReactAriaTableHead className="text-right">
            実行
          </VegaNonReactAriaTableHead>
          <TokenHeads />
        </VegaNonReactAriaTableRow>
      </VegaNonReactAriaTableHeader>
      <VegaNonReactAriaTableBody>
        {examUsages.map((examUsage) => (
          <VegaNonReactAriaTableRow key={examUsage.exam.id}>
            <VegaNonReactAriaTableCell>
              {examUsage.exam.examName}
            </VegaNonReactAriaTableCell>
            <VegaNonReactAriaTableCell className="text-right tabular-nums">
              {examUsage.runCount}
            </VegaNonReactAriaTableCell>
            <TokenCells summary={examUsage} />
            <CostCell summary={examUsage} />
          </VegaNonReactAriaTableRow>
        ))}
      </VegaNonReactAriaTableBody>
    </VegaNonReactAriaTable>
  )
}

/** モデルごとの表（使用トークンの多い順） */
export function ModelUsageTable({
  modelUsages,
}: {
  modelUsages: readonly ModelUsage[]
}) {
  return (
    <VegaNonReactAriaTable aria-label="モデルごとの使用トークン">
      <VegaNonReactAriaTableHeader>
        <VegaNonReactAriaTableRow>
          <VegaNonReactAriaTableHead>モデル</VegaNonReactAriaTableHead>
          <VegaNonReactAriaTableHead className="text-right">
            実行
          </VegaNonReactAriaTableHead>
          <TokenHeads />
        </VegaNonReactAriaTableRow>
      </VegaNonReactAriaTableHeader>
      <VegaNonReactAriaTableBody>
        {modelUsages.map((modelUsage) => (
          <VegaNonReactAriaTableRow
            key={`${modelUsage.provider}/${modelUsage.model}`}
          >
            <VegaNonReactAriaTableCell>
              <div className="font-mono text-xs">{modelUsage.model}</div>
              <div className="text-[10px] text-muted-foreground">
                {modelUsage.provider}
              </div>
            </VegaNonReactAriaTableCell>
            <VegaNonReactAriaTableCell className="text-right tabular-nums">
              {modelUsage.runCount}
            </VegaNonReactAriaTableCell>
            <TokenCells summary={modelUsage} />
            <CostCell summary={modelUsage} />
          </VegaNonReactAriaTableRow>
        ))}
      </VegaNonReactAriaTableBody>
    </VegaNonReactAriaTable>
  )
}
