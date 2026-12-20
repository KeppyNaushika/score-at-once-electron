"use client"

import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { Spinner } from "@/components/ui/spinner"
import type { UnifiedArchiveExportProgress } from "@/electron-src/lib/export/unified-archive/unifiedArchiveCreator"

import { EXPORT_PHASE_LABELS } from "./exportLabels"

interface ExportDialogFooterProps {
  isExporting: boolean
  /** main から届いた書き出しの進み具合。始めたばかりでまだ届いていなければ null */
  exportProgress: UnifiedArchiveExportProgress | null
  /** 下見を引き直している最中か */
  isCheckingScope: boolean
  canExport: boolean
  onCancel: () => void
  onExport: () => void
}

/** 詰めた大きさの割合（0〜100）。中身が空なら詰め終わり扱い */
const packingPercent = (
  progress: Extract<UnifiedArchiveExportProgress, { phase: "packing" }>
): number =>
  progress.totalBytes === 0
    ? 100
    : Math.floor((progress.packedBytes / progress.totalBytes) * 100)

/** 書き出しダイアログの下端: 進み具合と、キャンセル・書き出し */
export function ExportDialogFooter({
  isExporting,
  exportProgress,
  isCheckingScope,
  canExport,
  onCancel,
  onExport,
}: ExportDialogFooterProps) {
  return (
    <div className="flex items-center justify-between gap-4 border-t bg-muted/30 px-6 py-4">
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p
          aria-live="polite"
          className="flex items-center gap-2 text-sm text-muted-foreground"
        >
          {isExporting && (
            <>
              <Spinner />
              {exportProgress
                ? EXPORT_PHASE_LABELS[exportProgress.phase]
                : "書き出しています"}
              {exportProgress?.phase === "packing" &&
                exportProgress.totalFileCount > 0 && (
                  <span className="tabular-nums">
                    {exportProgress.packedFileCount.toLocaleString()} /{" "}
                    {exportProgress.totalFileCount.toLocaleString()} 件
                  </span>
                )}
            </>
          )}
          {!isExporting && isCheckingScope && (
            <>
              <Spinner />
              書き出す範囲を確かめています
            </>
          )}
        </p>
        {isExporting && exportProgress?.phase === "packing" && (
          <Progress
            aria-label="書き出しの進み具合"
            className="max-w-sm"
            value={packingPercent(exportProgress)}
          />
        )}
      </div>
      <div className="flex gap-2">
        <Button variant="outline" onPress={onCancel} isDisabled={isExporting}>
          キャンセル
        </Button>
        <Button onPress={onExport} isDisabled={!canExport}>
          書き出し
        </Button>
      </div>
    </div>
  )
}
