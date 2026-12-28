/**
 * 番号の既定（ラベルのプリセット）から、設問のラベルを決める。
 */

import type {
  AnswerSheetDefinition,
  BranchLabelScope,
  LabelAssignment,
  LabelCategory,
  MajorQuestion,
} from "@/types/answerSheetDefinition.types"

import {
  BRANCH_QUESTION_LABEL_PRESETS,
  parsePresetLabels,
} from "../../constants"
import { allSubQuestions } from "./definitionLookup"

/** 番号の既定から、次に足す実体のラベルを引く */
export function presetLabel(
  preset: string | undefined,
  index: number,
  fallback: string
): string {
  if (!preset) return fallback
  return parsePresetLabels(preset)[index] ?? fallback
}

/**
 * 番号の既定が無いときの小問ラベル。最初の小問（`createDefaultSubQuestion`）と同じ (1)(2)… の形
 */
export const defaultSubQuestionLabel = (index: number): string =>
  `(${index + 1})`

/** 番号の既定が無いときの枝問ラベル */
export const DEFAULT_BRANCH_LABELS = [
  "(ア)",
  "(イ)",
  "(ウ)",
  "(エ)",
  "(オ)",
  "(カ)",
  "(キ)",
  "(ク)",
  "(ケ)",
  "(コ)",
]

/**
 * 番号の既定を、いまの木のどの実体へ当てるかを決める。
 *
 * 大問と小問は通し。枝問は振り方（`branchScope`）に従い、既定は小問ごとに1から振り直す
 * （従来の見え方）。"majorQuestion" なら大問の中で小問をまたいで通しで振る。
 * **計算は renderer に置く**。IPC が運ぶのは結果だけ。
 */
export function labelAssignments(
  definition: AnswerSheetDefinition,
  category: LabelCategory,
  labels: string[],
  branchScope: BranchLabelScope = definition.labelPresets?.branchScope ??
    "subQuestion"
): LabelAssignment[] {
  if (category === "major") {
    return definition.majorQuestions.map((majorQuestion, index) => ({
      id: majorQuestion.id,
      label: labels[index] ?? majorQuestion.label,
    }))
  }
  if (category === "sub") {
    return definition.majorQuestions.flatMap((majorQuestion) =>
      majorQuestion.subQuestions.map((subQuestion, index) => ({
        id: subQuestion.id,
        label: labels[index] ?? subQuestion.label,
      }))
    )
  }
  if (branchScope === "majorQuestion") {
    return definition.majorQuestions.flatMap((majorQuestion) =>
      majorQuestion.subQuestions
        .flatMap((subQuestion) => subQuestion.branchQuestions)
        .map((branchQuestion, index) => ({
          id: branchQuestion.id,
          label: labels[index] ?? branchQuestion.label,
        }))
    )
  }
  return allSubQuestions(definition).flatMap((subQuestion) =>
    subQuestion.branchQuestions.map((branchQuestion, index) => ({
      id: branchQuestion.id,
      label: labels[index] ?? branchQuestion.label,
    }))
  )
}

/**
 * 小問の末尾に足す枝問の、番号の既定での位置。
 *
 * 小問ごとなら小問の中での位置。大問で通しなら、同じ大問の前の小問の枝問も数える
 * （後ろの小問の枝問は `branchRenumbering` が振り直す）
 */
export function nextBranchLabelIndex(
  majorQuestion: MajorQuestion | undefined,
  subQuestionId: string,
  branchScope: BranchLabelScope
): number {
  const subQuestions = majorQuestion?.subQuestions ?? []
  const subIndex = subQuestions.findIndex(
    (subQuestion) => subQuestion.id === subQuestionId
  )
  const ownCount = subQuestions[subIndex]?.branchQuestions.length ?? 0
  if (branchScope !== "majorQuestion") return ownCount
  return (
    subQuestions
      .slice(0, Math.max(subIndex, 0))
      .reduce(
        (acc, subQuestion) => acc + subQuestion.branchQuestions.length,
        0
      ) + ownCount
  )
}

/**
 * 大問で通しのとき、いまの木で番号がずれた枝問の振り直し。ずれが無い・小問ごとなら null。
 *
 * 枝問を足す・消す・並べ替える、小問を消す・並べ替えると、後ろの枝問の番号がずれる
 * （(ウ) が2つできる）。番号の既定が無ければ既定の ア・イ… で振る。手で書き換えた番号も
 * 振り直す（大問で通しを選んだ大問の番号は自動で揃える）
 */
export function branchRenumbering(
  definition: AnswerSheetDefinition
): { preset: string; relabeled: LabelAssignment[] } | null {
  if (definition.labelPresets?.branchScope !== "majorQuestion") return null
  const preset =
    definition.labelPresets.branch ?? BRANCH_QUESTION_LABEL_PRESETS[0]
  const currentLabels = new Map(
    allSubQuestions(definition).flatMap((subQuestion) =>
      subQuestion.branchQuestions.map((branchQuestion) => [
        branchQuestion.id,
        branchQuestion.label,
      ])
    )
  )
  const relabeled = labelAssignments(
    definition,
    "branch",
    parsePresetLabels(preset),
    "majorQuestion"
  ).filter(
    (assignment) => currentLabels.get(assignment.id) !== assignment.label
  )
  return relabeled.length > 0 ? { preset, relabeled } : null
}
