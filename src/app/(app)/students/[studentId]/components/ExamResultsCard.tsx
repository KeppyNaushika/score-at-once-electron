"use client"

import { ClipboardList } from "lucide-react"
import { useRouter } from "next/navigation"
import { useMemo } from "react"

import {
  VegaNonReactAriaTable,
  VegaNonReactAriaTableBody,
  VegaNonReactAriaTableCell,
  VegaNonReactAriaTableHead,
  VegaNonReactAriaTableHeader,
  VegaNonReactAriaTableRow,
} from "@/components/common/VegaNonReactAriaTable"
import { scoreRatePercent } from "@/components/score-trend/scoreRate"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { SortableTableHead } from "@/components/ui/SortableTableHead"
import type { StudentExamResult } from "@/electron-src/lib/prisma/student"
import { useTableSort } from "@/hooks/useTableSort"
import { examWorkflowSteps, workflowStepHref } from "@/lib/shared/workflowSteps"

interface ExamResultSortable {
  examId: string
  examName: string
  tags: string[]
  referenceDate: string | null
  totalScore: number
  original: StudentExamResult
}

interface ExamResultsCardProps {
  results: StudentExamResult[]
}

export function ExamResultsCard({ results }: ExamResultsCardProps) {
  const router = useRouter()

  const sortableData = useMemo<ExamResultSortable[]>(() => {
    return results.map((result) => ({
      examId: result.examId,
      examName: result.examName,
      tags: result.tags,
      referenceDate: result.referenceDate
        ? new Date(result.referenceDate).toISOString()
        : null,
      totalScore: result.totalScore,
      original: result,
    }))
  }, [results])

  const { sortedData, sortConfig, requestSort } = useTableSort(sortableData, {
    defaultSort: { key: "referenceDate", direction: "desc" },
  })

  const formatDate = (date: Date | null) => {
    if (!date) return "—"
    return new Date(date).toLocaleDateString("ja-JP")
  }

  const getStatusBadge = (result: StudentExamResult) => {
    if (result.status === "complete") {
      return (
        <Badge className="rounded-full bg-green-500 px-2.5 py-0.5 text-xs font-normal">
          採点完了
        </Badge>
      )
    } else if (result.status === "partial") {
      return (
        <Badge
          variant="outline"
          className="rounded-full border-yellow-500 px-2.5 py-0.5 text-xs font-normal text-yellow-600"
        >
          採点中 ({result.scoredCount}/{result.totalQuestions})
        </Badge>
      )
    }
    return (
      <Badge
        variant="secondary"
        className="rounded-full px-2.5 py-0.5 text-xs font-normal"
      >
        未採点
      </Badge>
    )
  }

  const getScoreDisplay = (result: StudentExamResult) => {
    if (result.status === "unscored") {
      return <span className="text-muted-foreground">—</span>
    }
    const percentage = Math.round(
      scoreRatePercent(result.totalScore, result.maxScore)
    )
    return (
      <div className="flex items-center gap-2">
        <span className="font-medium tabular-nums">
          {result.totalScore} / {result.maxScore}
        </span>
        <span className="text-sm text-muted-foreground tabular-nums">
          ({percentage}%)
        </span>
      </div>
    )
  }

  return (
    <Card className="mb-8 border-border/50 shadow-sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ClipboardList className="h-5 w-5" />
          試験成績一覧
          <span className="ml-1 text-lg font-normal text-muted-foreground tabular-nums">
            ({results.length}件)
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {sortedData.length > 0 ? (
          <div className="overflow-hidden rounded-xl border border-border/50">
            <VegaNonReactAriaTable>
              <VegaNonReactAriaTableHeader className="bg-card">
                <VegaNonReactAriaTableRow className="hover:bg-transparent">
                  <SortableTableHead
                    sortKey="examName"
                    currentSortKey={sortConfig.key}
                    currentDirection={sortConfig.direction}
                    onSort={(key) =>
                      requestSort(key as keyof ExamResultSortable)
                    }
                  >
                    試験名
                  </SortableTableHead>
                  <VegaNonReactAriaTableHead>タグ</VegaNonReactAriaTableHead>
                  <SortableTableHead
                    sortKey="referenceDate"
                    currentSortKey={sortConfig.key}
                    currentDirection={sortConfig.direction}
                    onSort={(key) =>
                      requestSort(key as keyof ExamResultSortable)
                    }
                  >
                    試験日
                  </SortableTableHead>
                  <SortableTableHead
                    sortKey="totalScore"
                    currentSortKey={sortConfig.key}
                    currentDirection={sortConfig.direction}
                    onSort={(key) =>
                      requestSort(key as keyof ExamResultSortable)
                    }
                  >
                    得点
                  </SortableTableHead>
                  <VegaNonReactAriaTableHead>状態</VegaNonReactAriaTableHead>
                </VegaNonReactAriaTableRow>
              </VegaNonReactAriaTableHeader>
              <VegaNonReactAriaTableBody>
                {sortedData.map(({ original: result }) => (
                  <VegaNonReactAriaTableRow
                    key={result.examId}
                    className="group cursor-pointer"
                    onClick={() =>
                      router.push(
                        workflowStepHref(
                          `/exams/${result.examId}`,
                          examWorkflowSteps,
                          "07-score-at-once"
                        )
                      )
                    }
                  >
                    <VegaNonReactAriaTableCell className="font-medium">
                      {result.examName}
                    </VegaNonReactAriaTableCell>
                    <VegaNonReactAriaTableCell>
                      {result.tags.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {result.tags.map((tag) => (
                            <Badge
                              key={tag}
                              variant="outline"
                              className="text-xs"
                            >
                              {tag}
                            </Badge>
                          ))}
                        </div>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </VegaNonReactAriaTableCell>
                    <VegaNonReactAriaTableCell className="tabular-nums">
                      {formatDate(result.referenceDate)}
                    </VegaNonReactAriaTableCell>
                    <VegaNonReactAriaTableCell>
                      {getScoreDisplay(result)}
                    </VegaNonReactAriaTableCell>
                    <VegaNonReactAriaTableCell>
                      {getStatusBadge(result)}
                    </VegaNonReactAriaTableCell>
                  </VegaNonReactAriaTableRow>
                ))}
              </VegaNonReactAriaTableBody>
            </VegaNonReactAriaTable>
          </div>
        ) : (
          <div className="py-12 text-center text-muted-foreground">
            <ClipboardList className="mx-auto mb-3 h-12 w-12 opacity-30" />
            <p>試験の記録がありません</p>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
