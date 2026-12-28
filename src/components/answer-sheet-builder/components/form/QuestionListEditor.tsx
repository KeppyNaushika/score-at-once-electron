"use client"

import { Plus } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type {
  GlobalSettings,
  LabelPresets,
  MajorQuestion,
} from "@/types/answerSheetDefinition.types"

import {
  BRANCH_QUESTION_LABEL_PRESETS,
  MAJOR_QUESTION_LABEL_PRESETS,
  parsePresetLabels,
  SUB_QUESTION_LABEL_PRESETS,
} from "../../constants"
import { movedIds } from "../../reorderIds"
import type { AsbEditorActions } from "../../types"
import { MajorQuestionForm } from "./MajorQuestionForm"

/** プリセット文字列の短縮表示ラベルを生成 */
function presetShortLabel(preset: string): string {
  const labels = parsePresetLabels(preset)
  if (labels.length >= 3) return `${labels[0]}${labels[1]}${labels[2]}...`
  return labels.join("")
}

interface QuestionListEditorProps {
  majorQuestions: MajorQuestion[]
  labelPresets?: LabelPresets
  definitionId: string
  actions: AsbEditorActions
  /** 用紙設定。縦書きの判定と、原稿用紙の列数の上限（段の幅）に要る */
  settings: GlobalSettings
}

export function QuestionListEditor({
  majorQuestions,
  labelPresets,
  definitionId,
  actions,
  settings,
}: QuestionListEditorProps) {
  return (
    <div className="space-y-3">
      {/* 既定の番号 */}
      <div className="rounded-lg border bg-muted/30 p-3">
        <h4 className="mb-2 text-xs font-semibold text-muted-foreground">
          既定の番号
        </h4>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5">
            <span className="text-xs whitespace-nowrap">大問</span>
            <Select
              aria-label="大問の既定の番号"
              value={labelPresets?.major ?? null}
              placeholder="選択..."
              onChange={(key) => {
                if (key !== null) actions.applyLabelPreset("major", String(key))
              }}
            >
              <SelectTrigger className="h-7 w-28 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {MAJOR_QUESTION_LABEL_PRESETS.map((preset) => (
                  <SelectItem key={preset} id={preset} className="text-xs">
                    {presetShortLabel(preset)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-xs whitespace-nowrap">小問</span>
            <Select
              aria-label="小問の既定の番号"
              value={labelPresets?.sub ?? null}
              placeholder="選択..."
              onChange={(key) => {
                if (key !== null) actions.applyLabelPreset("sub", String(key))
              }}
            >
              <SelectTrigger className="h-7 w-32 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SUB_QUESTION_LABEL_PRESETS.map((preset) => (
                  <SelectItem key={preset} id={preset} className="text-xs">
                    {presetShortLabel(preset)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-xs whitespace-nowrap">枝問</span>
            <Select
              aria-label="枝問の既定の番号"
              value={labelPresets?.branch ?? null}
              placeholder="選択..."
              onChange={(key) => {
                if (key !== null)
                  actions.applyLabelPreset("branch", String(key))
              }}
            >
              <SelectTrigger className="h-7 w-32 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {BRANCH_QUESTION_LABEL_PRESETS.map((preset) => (
                  <SelectItem key={preset} id={preset} className="text-xs">
                    {presetShortLabel(preset)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              aria-label="枝問の番号の振り方"
              value={labelPresets?.branchScope ?? "subQuestion"}
              onChange={(key) => {
                if (key === "subQuestion" || key === "majorQuestion") {
                  // 振り方を変えたら、今の枝問の既定（未設定なら既定の ア・イ…）で振り直す
                  actions.applyLabelPreset(
                    "branch",
                    labelPresets?.branch ?? BRANCH_QUESTION_LABEL_PRESETS[0],
                    key
                  )
                }
              }}
            >
              <SelectTrigger className="h-7 w-28 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem id="subQuestion" className="text-xs">
                  小問ごと
                </SelectItem>
                <SelectItem id="majorQuestion" className="text-xs">
                  大問で通し
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-muted-foreground">
          問題構成
        </h3>
        <Button
          variant="outline"
          size="sm"
          className="h-7 text-xs"
          onPress={actions.addMajorQuestion}
        >
          <Plus className="mr-1 h-3 w-3" />
          大問追加
        </Button>
      </div>

      <div className="space-y-2">
        {majorQuestions.map((majorQuestion, majorIndex) => (
          <MajorQuestionForm
            key={majorQuestion.id}
            majorQuestion={majorQuestion}
            majorIndex={majorIndex}
            definitionId={definitionId}
            actions={actions}
            settings={settings}
            onMoveUp={
              majorIndex > 0
                ? () =>
                    actions.reorderMajorQuestions(
                      movedIds(majorQuestions, majorIndex, majorIndex - 1)
                    )
                : undefined
            }
            onMoveDown={
              majorIndex < majorQuestions.length - 1
                ? () =>
                    actions.reorderMajorQuestions(
                      movedIds(majorQuestions, majorIndex, majorIndex + 1)
                    )
                : undefined
            }
          />
        ))}
      </div>

      {majorQuestions.length === 0 && (
        <div className="py-8 text-center text-sm text-muted-foreground">
          大問がありません。「大問追加」ボタンで追加してください。
        </div>
      )}
    </div>
  )
}
