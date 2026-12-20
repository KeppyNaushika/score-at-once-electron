"use client"

import { TriangleAlert } from "lucide-react"
import { useId } from "react"

import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"

interface OverwriteToggleProps {
  allowOverwrite: boolean
  onAllowOverwriteChange: (allow: boolean) => void
}

export function OverwriteToggle({
  allowOverwrite,
  onAllowOverwriteChange,
}: OverwriteToggleProps) {
  const overwriteLabelId = useId()
  return (
    <div className="flex items-center gap-2">
      <Switch
        id="overwrite-toggle"
        aria-labelledby={overwriteLabelId}
        isSelected={allowOverwrite}
        onChange={onAllowOverwriteChange}
      />
      <Label
        id={overwriteLabelId}
        htmlFor="overwrite-toggle"
        className="flex items-center gap-1 text-sm"
      >
        <TriangleAlert
          className={`h-3 w-3 transition-opacity ${
            allowOverwrite
              ? "text-orange-500 opacity-100"
              : "text-gray-400 opacity-30"
          }`}
        />
        既存答案上書き
      </Label>
    </div>
  )
}
