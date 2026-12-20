"use client"

import { Crosshair } from "lucide-react"
import { useId } from "react"

import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import {
  Popover,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/components/ui/popover"
import { Switch } from "@/components/ui/switch"

interface MarkerCorrectionToggleProps {
  enabled: boolean
  available: boolean
  diagnostics?: string
  onChange: (enabled: boolean) => void
}

export function MarkerCorrectionToggle({
  enabled,
  available,
  diagnostics,
  onChange,
}: MarkerCorrectionToggleProps) {
  const markerCorrectionLabelId = useId()
  return (
    <div className="flex items-center gap-2">
      <Switch
        id="marker-correction-toggle"
        aria-labelledby={markerCorrectionLabelId}
        isSelected={enabled}
        onChange={onChange}
        isDisabled={!available}
      />
      <Label
        id={markerCorrectionLabelId}
        htmlFor="marker-correction-toggle"
        className={`flex items-center gap-1 text-sm ${
          !available ? "text-gray-400" : ""
        }`}
      >
        <Crosshair
          className={`h-3 w-3 transition-opacity ${
            enabled && available
              ? "text-blue-500 opacity-100"
              : "text-gray-400 opacity-30"
          }`}
        />
        OMRマーカー補正
      </Label>
      {/* 使えない理由は画面に短く出す（横に並ぶ欄が崩れないよう短く留める）。
          診断の全文は押すと開く小窓で読む */}
      {!available && (
        <span className="text-xs whitespace-nowrap text-gray-500">
          （模範解答にマーカーなし）
        </span>
      )}
      {!available && diagnostics && (
        <PopoverTrigger>
          <Button
            variant="ghost"
            size="xs"
            aria-label="OMRマーカーを検出できない理由の詳細"
          >
            詳細
          </Button>
          <Popover placement="bottom end" className="w-96 max-w-[90vw]">
            <PopoverHeader>
              <PopoverTitle>模範解答にOMRマーカーが検出できません</PopoverTitle>
            </PopoverHeader>
            <pre className="max-h-64 overflow-auto text-xs whitespace-pre-wrap text-muted-foreground">
              {diagnostics}
            </pre>
          </Popover>
        </PopoverTrigger>
      )}
    </div>
  )
}
