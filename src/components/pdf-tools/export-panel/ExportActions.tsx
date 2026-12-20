"use client"

import { FileImage, Files, FileText, type LucideIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import type { ImportedFile, OutputSheet } from "@/types/pdfTools.types"

import { useOutputExport } from "./hooks/useOutputExport"

interface ExportActionsProps {
  /** 出力の各ページ（元ページそのままか、N-up の面） */
  outputSheets: OutputSheet[]
  importedFiles: ImportedFile[]
  isProcessing: boolean
  onProcessingChange: (processing: boolean) => void
}

/** 出力ボタン（PDF・PDF 分割・PNG）。書き出しの処理は useOutputExport */
export default function ExportActions({
  outputSheets,
  importedFiles,
  isProcessing,
  onProcessingChange,
}: ExportActionsProps) {
  const { exportKind, exportMergedPdf, exportSplitPdf, exportPng } =
    useOutputExport({ outputSheets, importedFiles, onProcessingChange })

  const pageCount = outputSheets.length

  // ボタンの名前は中の文字（label）。何をするかの説明はボタンの下に出す（タッチでも読める）
  const exportButtons: {
    isExporting: boolean
    label: string
    description: string
    Icon: LucideIcon
    variant: "default" | "outline"
    onPress: () => Promise<void>
  }[] = [
    {
      isExporting: exportKind === "merged-pdf",
      label: "PDF（1ファイルにまとめる）",
      description: "全ページを1つのPDFにまとめて保存します",
      Icon: FileText,
      variant: "default",
      onPress: exportMergedPdf,
    },
    {
      isExporting: exportKind === "split-pdf",
      label: "PDF（ページ別に分割）",
      description:
        "1ページ1ファイルのPDFに分割して、選んだフォルダへ保存します",
      Icon: Files,
      variant: "outline",
      onPress: exportSplitPdf,
    },
    {
      isExporting: exportKind === "png",
      label: "PNG（ページ別）",
      description: "1ページ1ファイルのPNGとして、選んだフォルダへ保存します",
      Icon: FileImage,
      variant: "outline",
      onPress: exportPng,
    },
  ]

  // 1つずつ縦に並べ、ボタンの下に説明を出す。狭い幅ではボタンの文字を隠さず折り返す
  return (
    <div className="flex w-full flex-col gap-3">
      {exportButtons.map((exportButton) => (
        <div key={exportButton.label} className="flex flex-col gap-1">
          <Button
            variant={exportButton.variant}
            onPress={exportButton.onPress}
            isDisabled={isProcessing || pageCount === 0}
            className="h-auto min-h-8 w-full min-w-0 py-1.5 whitespace-normal"
          >
            {exportButton.isExporting ? <Spinner /> : <exportButton.Icon />}
            {exportButton.label}
          </Button>
          <p className="text-xs text-muted-foreground">
            {exportButton.description}
          </p>
        </div>
      ))}
    </div>
  )
}
