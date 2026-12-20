"use client"

import { ChevronDown, ChevronRight } from "lucide-react"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { tableLabel } from "@/lib/shared/tableLabels"
import type { UnifiedArchiveMissingFile } from "@/types/unifiedArchive.types"

import { missingFileDescription } from "./exportLabels"

interface ExportPreviewDetailsProps {
  /** 表名 → 範囲に入る行の数 */
  rowCounts: Readonly<Record<string, number>>
  missingFiles: readonly UnifiedArchiveMissingFile[]
}

/** 書き出す前の確認: 折りたたんだ全表の行数と、欠けている画像（主な表の数は「書き出すもの」の右に出す） */
export function ExportPreviewDetails({
  rowCounts,
  missingFiles,
}: ExportPreviewDetailsProps) {
  const [isAllTablesOpen, setIsAllTablesOpen] = useState(false)
  const [isMissingFilesOpen, setIsMissingFilesOpen] = useState(false)

  const allTableCounts = Object.entries(rowCounts)

  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold">書き出す内容</h3>
      <Button
        variant="ghost"
        onPress={() => setIsAllTablesOpen((prev) => !prev)}
        aria-expanded={isAllTablesOpen}
        className="flex h-auto justify-start gap-1 border-0 p-0 text-sm font-normal text-muted-foreground hover:bg-transparent hover:text-muted-foreground aria-expanded:bg-transparent aria-expanded:text-muted-foreground"
      >
        {isAllTablesOpen ? (
          <ChevronDown className="size-4" />
        ) : (
          <ChevronRight className="size-4" />
        )}
        全ての表（{allTableCounts.length}）
      </Button>
      {isAllTablesOpen && (
        <dl className="grid max-h-40 grid-cols-3 gap-x-4 gap-y-1 overflow-y-auto rounded-md bg-muted p-2 text-xs">
          {allTableCounts.map(([table, rowCount]) => (
            <div key={table} className="flex justify-between gap-2">
              <dt>{tableLabel(table)}</dt>
              <dd className="tabular-nums">{rowCount}</dd>
            </div>
          ))}
        </dl>
      )}

      {missingFiles.length > 0 && (
        <div className="space-y-1 text-sm">
          <Button
            variant="ghost"
            onPress={() => setIsMissingFilesOpen((prev) => !prev)}
            aria-expanded={isMissingFilesOpen}
            className="flex h-auto justify-start gap-1 border-0 p-0 text-left text-sm font-medium whitespace-normal text-orange-600 hover:bg-transparent hover:text-orange-600 aria-expanded:bg-transparent aria-expanded:text-orange-600"
          >
            {isMissingFilesOpen ? (
              <ChevronDown className="size-4" />
            ) : (
              <ChevronRight className="size-4" />
            )}
            欠けている画像 {missingFiles.length}件（画像なしで書き出します）
          </Button>
          {isMissingFilesOpen && (
            // 同じパスが2度来ることは無いが、パスを key にせず改行で並べる（結果の表示と同じ）
            <div className="max-h-32 overflow-y-auto rounded-md bg-muted p-2 font-mono text-xs break-all whitespace-pre-wrap">
              {missingFiles.map(missingFileDescription).join("\n")}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
