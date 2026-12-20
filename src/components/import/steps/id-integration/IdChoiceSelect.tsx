"use client"

import type { Key } from "react-aria-components"

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type { IdChoice } from "@/types/examArchive.types"
import { isIdChoice } from "@/types/examArchive.types"

interface IdChoiceSelectProps {
  idChoice: IdChoice
  onIdChoiceChange: (idChoice: IdChoice) => void
}

/**
 * 同一として扱うときに、どちらの ID に合わせるかを選ぶ
 */
export function IdChoiceSelect({
  idChoice,
  onIdChoiceChange,
}: IdChoiceSelectProps) {
  const handleSelectionChange = (key: Key | null) => {
    if (key === null) return
    const selectedIdChoice = String(key)
    if (!isIdChoice(selectedIdChoice)) return
    onIdChoiceChange(selectedIdChoice)
  }

  return (
    <Select
      value={idChoice}
      onChange={handleSelectionChange}
      aria-label="使う ID"
    >
      <SelectTrigger className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem id="use_existing_id">このPCのIDを使う</SelectItem>
        <SelectItem id="use_import_id">ファイルのIDを使う</SelectItem>
      </SelectContent>
    </Select>
  )
}
