"use client"

import type { KeyboardEvent } from "react"
import { Radio, RadioGroup } from "react-aria-components"

import { PDF_EXPORT_MODES, type PdfExportMode } from "@/types/pdfTools.types"
import { isOneOf } from "@/types/stringUnion"

const EXPORT_MODE_LABELS: Record<PdfExportMode, string> = {
  merge: "結合",
  interleave: "交互挿入",
}

interface ExportModeToggleProps {
  mode: PdfExportMode
  onModeChange: (mode: PdfExportMode) => void
  disabled: boolean
}

/**
 * 出力モード（結合・交互挿入）を選ぶボタンの組。出力パネルの見出しの右端に置く。
 *
 * 見た目はボタンを横に並べたセグメント型（他の画面の ToggleGroup の outline・sm・
 * 主色と同じ）だが、中身は radio にする。ToggleGroup は矢印キーでフォーカスを動かす
 * だけで、Space を押すまで選択が変わらない。radio なら矢印キーで選択ごと移る。
 *
 * 端で回り込ませない。モードを変えると並び順を作り直すので、矢印キーを
 * 押し続けたときに作り直しが繰り返されないようにする（選択肢が2つなので、回り込まなく
 * ても左右の矢印でどちらへも行ける）。react-aria の RadioGroup は端で回り込み、切る
 * 設定を持たないので、端から外へ向かう矢印キーは包みの div が先に受けて捨てる。
 * ui/radio-group の RadioGroupItem は丸い印の付いた形なので使わず、プリミティブに
 * セグメントの見た目を付ける
 */
export default function ExportModeToggle({
  mode,
  onModeChange,
  disabled,
}: ExportModeToggleProps) {
  const firstMode = PDF_EXPORT_MODES[0]
  const lastMode = PDF_EXPORT_MODES[PDF_EXPORT_MODES.length - 1]

  /** 端から外へ向かう矢印キー（回り込み）を、RadioGroup に届く前に捨てる */
  const stopWrapAround = (event: KeyboardEvent<HTMLDivElement>) => {
    const isToPrevious = event.key === "ArrowLeft" || event.key === "ArrowUp"
    const isToNext = event.key === "ArrowRight" || event.key === "ArrowDown"
    if (
      (isToPrevious && mode === firstMode) ||
      (isToNext && mode === lastMode)
    ) {
      event.preventDefault()
      event.stopPropagation()
    }
  }

  return (
    <div onKeyDownCapture={stopWrapAround} className="w-fit shrink-0">
      <RadioGroup
        value={mode}
        onChange={(value) => {
          if (isOneOf(PDF_EXPORT_MODES, value)) onModeChange(value)
        }}
        orientation="horizontal"
        isDisabled={disabled}
        aria-label="出力モード"
        className="flex w-fit shrink-0 items-center rounded-md shadow-xs"
      >
        {PDF_EXPORT_MODES.map((exportMode) => (
          <Radio
            key={exportMode}
            value={exportMode}
            className="inline-flex h-8 cursor-default items-center justify-center border border-l-0 border-input bg-transparent px-2.5 text-xs font-medium whitespace-nowrap transition-[color,box-shadow] outline-none first:rounded-l-md first:border-l last:rounded-r-md hover:bg-accent hover:text-accent-foreground data-focus-visible:z-10 data-focus-visible:border-ring data-focus-visible:ring-[3px] data-focus-visible:ring-ring/50 data-selected:bg-primary data-selected:text-primary-foreground data-disabled:pointer-events-none data-disabled:opacity-50"
          >
            {EXPORT_MODE_LABELS[exportMode]}
          </Radio>
        ))}
      </RadioGroup>
    </div>
  )
}
