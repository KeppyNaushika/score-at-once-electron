"use client"

import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type {
  AnswerBox,
  AnswerBoxCorner,
} from "@/types/answerSheetDefinition.types"
import { isAnswerBoxCorner } from "@/types/answerSheetDefinition.types"

import { SliderWithInput } from "./SliderWithInput"

/** 「枠を置かない」を表す選択肢の id（DB には null で入る） */
const NONE_OPTION_ID = "none"

const CORNER_OPTIONS: { id: AnswerBoxCorner; label: string }[] = [
  { id: "bottom-right", label: "右下" },
  { id: "bottom-left", label: "左下" },
  { id: "top-right", label: "右上" },
  { id: "top-left", label: "左上" },
]

/** 枠を置き始めたときの大きさ（mm）。求める過程の欄の「(答)」の枠ほど */
const INITIAL_SIZE_MM = { widthMm: 40, heightMm: 10 }

interface AnswerBoxEditorProps {
  answerBox: AnswerBox | undefined
  /** 「なし」に戻したときは `undefined` */
  onChange: (answerBox: AnswerBox | undefined) => void
}

/**
 * 欄の中の答えの枠。
 *
 * 欄の角に置き、その角で交わる2辺は欄の罫線を共有する。求める過程を書く欄の右下の「(答)」の
 * 枠のような形を、欄を分けずに作れる（採点では欄1つのまま）。枠の中の文字は、欄の文字を角に
 * 寄せて置く。
 */
export function AnswerBoxEditor({ answerBox, onChange }: AnswerBoxEditorProps) {
  const updateCorner = (key: string) => {
    if (!isAnswerBoxCorner(key)) {
      onChange(undefined)
      return
    }
    onChange({ ...INITIAL_SIZE_MM, ...answerBox, corner: key })
  }

  return (
    <div className="space-y-1">
      <Label className="text-xs">答えの枠（この欄の角）</Label>
      <Select
        aria-label="答えの枠の角"
        value={answerBox?.corner ?? NONE_OPTION_ID}
        onChange={(key) => updateCorner(String(key))}
      >
        <SelectTrigger className="h-7 w-full text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem id={NONE_OPTION_ID}>なし</SelectItem>
          {CORNER_OPTIONS.map((option) => (
            <SelectItem key={option.id} id={option.id}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {answerBox && (
        <>
          <SliderWithInput
            label="枠の幅 (mm)"
            value={answerBox.widthMm}
            min={5}
            max={200}
            step={0.5}
            onChange={(widthMm) => onChange({ ...answerBox, widthMm })}
          />
          <SliderWithInput
            label="枠の高さ (mm)"
            value={answerBox.heightMm}
            min={5}
            max={200}
            step={0.5}
            onChange={(heightMm) => onChange({ ...answerBox, heightMm })}
          />
        </>
      )}
    </div>
  )
}
