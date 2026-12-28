/**
 * 03 のマーク欄の設定で、編集中の行（下書き）を扱う純粋関数。
 *
 * 採点枠1つはマーク欄の行を1つ以上持ち、行が2つ以上なら完答（全部の行が合って配点）になる
 * （plans/compound-answer-design.md §7-2）。
 */

import {
  CHOICE_LABEL_PRESETS,
  detectChoiceLabelPreset,
} from "@/lib/omr/omrChoiceLabelPresets"
import {
  clampOmrChoiceCount,
  MAX_OMR_CHOICES,
  MIN_OMR_CHOICES,
} from "@/lib/omr/omrChoiceLimits"
import type { CropRegionOmrConfigWithOptions } from "@/types/omr.types"

/** 選択肢の記号の既定（ア〜ソ。選択肢の数の上限まで足りる） */
const DEFAULT_CHOICE_LABELS = [..."アイウエオカキクケコサシ"]

/** 行の名前の既定（ア・イ・ウ…） */
const DEFAULT_ROW_LABELS = [..."アイウエオカキクケコサシスセソタチツテト"]

/** 新しい枠の最初の行の選択肢の数 */
const DEFAULT_NUM_CHOICES = 4

/** 編集中のマーク欄の1行 */
export interface OmrRowDraft {
  /** React の key。保存済みの行なら行の id、新しい行は作ったときの乱数 */
  key: string
  /** 保存済みの行の id。新しい行は undefined */
  id: string | undefined
  label: string
  numChoices: number
  choiceLayout: "horizontal" | "vertical"
  choiceLabels: string[]
  correctIndices: ReadonlySet<number>
}

const defaultChoiceLabel = (choiceIndex: number): string =>
  DEFAULT_CHOICE_LABELS[choiceIndex] ?? `${choiceIndex + 1}`

const toChoiceLayout = (layout: string | null): "horizontal" | "vertical" =>
  layout === "vertical" ? "vertical" : "horizontal"

/** 保存済みの行を下書きにする。行が無ければ、新しい行を1つ用意する */
export function toOmrRowDrafts(
  savedRows: CropRegionOmrConfigWithOptions[]
): OmrRowDraft[] {
  if (savedRows.length === 0) return [newOmrRowDraft(null, 0)]
  return [...savedRows]
    .sort((rowA, rowB) => rowA.order - rowB.order)
    .map((savedRow) => ({
      key: savedRow.id,
      id: savedRow.id,
      label: savedRow.label ?? "",
      numChoices: savedRow.numChoices ?? savedRow.choiceOptions.length,
      choiceLayout: toChoiceLayout(savedRow.choiceLayout),
      choiceLabels: savedRow.choiceOptions.map((option) => option.label),
      correctIndices: new Set(
        savedRow.choiceOptions
          .filter((option) => option.isCorrect)
          .map((option) => option.choiceIndex)
      ),
    }))
}

/**
 * 新しい行の下書き。前の行があれば選択肢の数・並び・記号を写す（共通テストの「アイ」のように
 * 同じ並びの行が続くのがふつうなので）。正答は写さない
 */
export function newOmrRowDraft(
  previousRow: OmrRowDraft | null,
  rowIndex: number
): OmrRowDraft {
  const numChoices = previousRow?.numChoices ?? DEFAULT_NUM_CHOICES
  return {
    key: crypto.randomUUID(),
    id: undefined,
    label: DEFAULT_ROW_LABELS[rowIndex] ?? `${rowIndex + 1}`,
    numChoices,
    choiceLayout: previousRow?.choiceLayout ?? "horizontal",
    choiceLabels:
      previousRow?.choiceLabels.slice() ??
      Array.from({ length: numChoices }, (_, choiceIndex) =>
        defaultChoiceLabel(choiceIndex)
      ),
    correctIndices: new Set(),
  }
}

/** 記号の並びを差し替える。選択肢の数は記号の数になり、範囲外の正答は外す */
const withChoiceLabels = (
  row: OmrRowDraft,
  choiceLabels: string[]
): OmrRowDraft => ({
  ...row,
  numChoices: choiceLabels.length,
  choiceLabels,
  correctIndices: new Set(
    [...row.correctIndices].filter(
      (choiceIndex) => choiceIndex < choiceLabels.length
    )
  ),
})

/**
 * 選択肢の数を変える。記号は今の記号のプリセットの続きで補い（プリセットの外は既定で補う）、
 * 範囲外の正答は外す
 */
export function withNumChoices(
  row: OmrRowDraft,
  requestedNumChoices: number
): OmrRowDraft {
  const numChoices = clampOmrChoiceCount(requestedNumChoices, row.numChoices)
  const presetLabels =
    CHOICE_LABEL_PRESETS.find(
      (preset) => preset.value === detectChoiceLabelPreset(row.choiceLabels)
    )?.labels ?? []
  return withChoiceLabels(
    row,
    Array.from(
      { length: numChoices },
      (_, choiceIndex) =>
        presetLabels[choiceIndex] ??
        row.choiceLabels[choiceIndex] ??
        defaultChoiceLabel(choiceIndex)
    )
  )
}

/** 記号のプリセットを選ぶ。選択肢の数はプリセットの記号の数になる */
export function withChoiceLabelPreset(
  row: OmrRowDraft,
  presetValue: string
): OmrRowDraft {
  const preset = CHOICE_LABEL_PRESETS.find(
    (presetOption) => presetOption.value === presetValue
  )
  if (!preset || preset.labels.length < MIN_OMR_CHOICES) return row
  return withChoiceLabels(row, preset.labels.slice(0, MAX_OMR_CHOICES))
}

/** 自分で入力した記号にする。記号が少なすぎれば変えない。多すぎる分は捨てる */
export function withCustomChoiceLabels(
  row: OmrRowDraft,
  choiceLabels: string[]
): OmrRowDraft {
  if (choiceLabels.length < MIN_OMR_CHOICES) return row
  return withChoiceLabels(row, choiceLabels.slice(0, MAX_OMR_CHOICES))
}

/** 行を1つ上下に動かす（端なら動かさない） */
export function moveOmrRow(
  rows: OmrRowDraft[],
  rowKey: string,
  direction: -1 | 1
): OmrRowDraft[] {
  const fromIndex = rows.findIndex((row) => row.key === rowKey)
  const toIndex = fromIndex + direction
  if (fromIndex < 0 || toIndex < 0 || toIndex >= rows.length) return rows
  const moved = rows.slice()
  const [row] = moved.splice(fromIndex, 1)
  moved.splice(toIndex, 0, row)
  return moved
}

/**
 * 順不同を選べるか。比べるのは選択肢の記号なので、全部の行が同じ記号の並びを持つときだけ
 */
export function canBeUnordered(rows: OmrRowDraft[]): boolean {
  const [firstRow] = rows
  if (!firstRow || rows.length < 2) return false
  const firstLabels = JSON.stringify(firstRow.choiceLabels)
  return rows.every((row) => JSON.stringify(row.choiceLabels) === firstLabels)
}

/**
 * 下書きを保存の形にする。保存済みの行の選択肢のバブルの位置（解答用紙作成から来たもの）は、
 * 同じ選択肢の番号に引き継ぐ。行が1つなら行の名前は持たない
 */
export function toSaveRows(
  rows: OmrRowDraft[],
  savedRows: CropRegionOmrConfigWithOptions[]
) {
  const savedRowById = new Map(
    savedRows.map((savedRow) => [savedRow.id, savedRow])
  )
  return rows.map((row) => {
    const savedOptions = new Map(
      (row.id === undefined
        ? undefined
        : savedRowById.get(row.id)
      )?.choiceOptions.map((option) => [option.choiceIndex, option])
    )
    return {
      id: row.id,
      label:
        rows.length > 1 && row.label.trim() !== "" ? row.label.trim() : null,
      type: "choice" as const,
      numChoices: row.numChoices,
      choiceLayout: row.choiceLayout,
      choiceOptions: row.choiceLabels.map((label, choiceIndex) => {
        const savedOption = savedOptions.get(choiceIndex)
        return {
          choiceIndex,
          label,
          isCorrect: row.correctIndices.has(choiceIndex),
          shape: savedOption?.shape ?? null,
          normalizedCx: savedOption?.normalizedCx ?? null,
          normalizedCy: savedOption?.normalizedCy ?? null,
          normalizedWidth: savedOption?.normalizedWidth ?? null,
          normalizedHeight: savedOption?.normalizedHeight ?? null,
        }
      }),
    }
  })
}
