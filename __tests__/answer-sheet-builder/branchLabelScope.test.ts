// @vitest-environment jsdom
/**
 * 枝問の番号の振り方（小問ごと／大問で通し）のテスト
 *
 * 共通テストのように、大問の中で小問をまたいで ア・イ・ウ… と続けて振れること
 * （plans/compound-answer-design.md §7-1-1）。
 */

import { act, renderHook } from "@testing-library/react"
import { describe, expect, it } from "vitest"

import { useAnswerSheetDefinition } from "@/components/answer-sheet-builder/hooks/useAnswerSheetDefinition"
import type {
  AnswerSheetDefinition,
  AnswerSheetEditAction,
} from "@/types/answerSheetDefinition.types"

import {
  createDefaultBranchQuestion,
  createDefaultDefinition,
  createDefaultMajorQuestion,
  createDefaultSubQuestion,
  parsePresetLabels,
} from "../../src/components/answer-sheet-builder/constants"
import {
  branchRenumbering,
  labelAssignments,
  nextBranchLabelIndex,
} from "../../src/components/answer-sheet-builder/hooks/definition/questionLabels"

const KATAKANA_LABELS = parsePresetLabels("(ア)(イ)(ウ)(エ)(オ)")

/** 大問1つに、枝問2つ・1つ・2つの小問を並べた定義（共通テストの アイ／ウ／エオ の形） */
function createDefinition() {
  const majorQuestion = createDefaultMajorQuestion("1")
  majorQuestion.subQuestions = [2, 1, 2].map((branchCount, subIndex) => ({
    ...createDefaultSubQuestion(`(${subIndex + 1})`),
    branchQuestions: Array.from({ length: branchCount }, () =>
      createDefaultBranchQuestion()
    ),
  }))
  const secondMajorQuestion = createDefaultMajorQuestion("2")
  secondMajorQuestion.subQuestions = [
    {
      ...createDefaultSubQuestion("(1)"),
      branchQuestions: [createDefaultBranchQuestion()],
    },
  ]
  return {
    ...createDefaultDefinition(),
    majorQuestions: [majorQuestion, secondMajorQuestion],
  }
}

describe("labelAssignments（枝問）", () => {
  it("小問ごとでは、小問ごとに ア から振り直す", () => {
    const definition = createDefinition()
    const labels = labelAssignments(
      definition,
      "branch",
      KATAKANA_LABELS,
      "subQuestion"
    ).map((assignment) => assignment.label)

    expect(labels).toEqual(["(ア)", "(イ)", "(ア)", "(ア)", "(イ)", "(ア)"])
  })

  it("大問で通しでは、大問の中で小問をまたいで続け、次の大問で ア に戻る", () => {
    const definition = createDefinition()
    const labels = labelAssignments(
      definition,
      "branch",
      KATAKANA_LABELS,
      "majorQuestion"
    ).map((assignment) => assignment.label)

    expect(labels).toEqual(["(ア)", "(イ)", "(ウ)", "(エ)", "(オ)", "(ア)"])
  })

  it("振り方を渡さなければ、定義に保存された振り方に従う", () => {
    const definition = {
      ...createDefinition(),
      labelPresets: { branchScope: "majorQuestion" as const },
    }
    const labels = labelAssignments(definition, "branch", KATAKANA_LABELS).map(
      (assignment) => assignment.label
    )

    expect(labels[2]).toBe("(ウ)")
  })
})

describe("nextBranchLabelIndex", () => {
  it("小問ごとなら小問の中の位置、大問で通しなら前の小問の枝問も数える", () => {
    const [majorQuestion] = createDefinition().majorQuestions
    const thirdSubQuestionId = majorQuestion.subQuestions[2].id

    expect(
      nextBranchLabelIndex(majorQuestion, thirdSubQuestionId, "subQuestion")
    ).toBe(2)
    expect(
      nextBranchLabelIndex(majorQuestion, thirdSubQuestionId, "majorQuestion")
    ).toBe(5)
  })
})

/** 編集フックを、書き込みへ渡った意図と、元に戻したときの姿を控えながら動かす */
function renderEditor(initial: AnswerSheetDefinition) {
  const edits: AnswerSheetEditAction[] = []
  const restored: AnswerSheetDefinition[] = []
  const rendered = renderHook(() =>
    useAnswerSheetDefinition({
      initial,
      onEdit: (action) => edits.push(action),
      onRestore: (definition) => restored.push(definition),
    })
  )
  return { ...rendered, edits, restored }
}

/** 大問ごとの枝問の番号 */
const branchLabelsByMajor = (definition: AnswerSheetDefinition) =>
  definition.majorQuestions.map((majorQuestion) =>
    majorQuestion.subQuestions.flatMap((subQuestion) =>
      subQuestion.branchQuestions.map((branchQuestion) => branchQuestion.label)
    )
  )

/** 大問で通しで、既定の ア・イ… を当てた定義 */
function numberedAcrossMajor(): AnswerSheetDefinition {
  const definition: AnswerSheetDefinition = {
    ...createDefinition(),
    labelPresets: { branchScope: "majorQuestion" },
  }
  const relabeled = branchRenumbering(definition)?.relabeled ?? []
  const labels = new Map(
    relabeled.map((assignment) => [assignment.id, assignment.label])
  )
  return {
    ...definition,
    majorQuestions: definition.majorQuestions.map((majorQuestion) => ({
      ...majorQuestion,
      subQuestions: majorQuestion.subQuestions.map((subQuestion) => ({
        ...subQuestion,
        branchQuestions: subQuestion.branchQuestions.map((branchQuestion) => ({
          ...branchQuestion,
          label: labels.get(branchQuestion.id) ?? branchQuestion.label,
        })),
      })),
    })),
  }
}

describe("大問で通しの振り直し", () => {
  it("前の小問に枝問を足すと、後ろの小問の枝問を振り直す", () => {
    const initial = numberedAcrossMajor()
    expect(branchLabelsByMajor(initial)).toEqual([
      ["(ア)", "(イ)", "(ウ)", "(エ)", "(オ)"],
      ["(ア)"],
    ])
    const { result, edits } = renderEditor(initial)

    act(() => {
      result.current.actions.addBranchQuestion(
        initial.majorQuestions[0].subQuestions[0].id
      )
    })

    expect(branchLabelsByMajor(result.current.definition)).toEqual([
      ["(ア)", "(イ)", "(ウ)", "(エ)", "(オ)", "(カ)"],
      ["(ア)"],
    ])
    // 足した枝問は足したときの番号のまま。振り直しの書き込みは後ろの3つだけ
    expect(edits.map((action) => action.type)).toEqual([
      "ADD_BRANCH_QUESTION",
      "RENUMBER_BRANCH_QUESTIONS",
    ])
    const renumber = edits[1]
    expect(
      renumber.type === "RENUMBER_BRANCH_QUESTIONS" &&
        renumber.payload.relabeled.map((assignment) => assignment.label)
    ).toEqual(["(エ)", "(オ)", "(カ)"])
  })

  it("枝問を消すと、後ろを詰めて振り直す", () => {
    const initial = numberedAcrossMajor()
    const { result } = renderEditor(initial)

    act(() => {
      result.current.actions.deleteBranchQuestion(
        initial.majorQuestions[0].subQuestions[0].branchQuestions[0].id
      )
    })

    expect(branchLabelsByMajor(result.current.definition)).toEqual([
      ["(ア)", "(イ)", "(ウ)", "(エ)"],
      ["(ア)"],
    ])
  })

  it("小問を並べ替えると、新しい並びで振り直す", () => {
    const initial = numberedAcrossMajor()
    const [first, second, third] = initial.majorQuestions[0].subQuestions
    const { result } = renderEditor(initial)

    act(() => {
      result.current.actions.reorderSubQuestions(initial.majorQuestions[0].id, [
        second.id,
        first.id,
        third.id,
      ])
    })

    expect(branchLabelsByMajor(result.current.definition)[0]).toEqual([
      "(ア)",
      "(イ)",
      "(ウ)",
      "(エ)",
      "(オ)",
    ])
  })

  it("元に戻すと、足す前の姿へ1回で戻る（番号だけ戻った姿を挟まない）", () => {
    const initial = numberedAcrossMajor()
    const { result, restored } = renderEditor(initial)

    act(() => {
      result.current.actions.addBranchQuestion(
        initial.majorQuestions[0].subQuestions[0].id
      )
    })
    act(() => {
      result.current.undo()
    })

    expect(branchLabelsByMajor(restored[0])).toEqual(
      branchLabelsByMajor(initial)
    )
    expect(result.current.canUndo).toBe(false)
  })

  it("小問ごとでは振り直さない", () => {
    const initial = createDefinition()
    const { result, edits } = renderEditor(initial)

    act(() => {
      result.current.actions.addBranchQuestion(
        initial.majorQuestions[0].subQuestions[0].id
      )
    })

    expect(edits.map((action) => action.type)).toEqual(["ADD_BRANCH_QUESTION"])
  })
})

describe("番号の既定が無いときの小問の番号", () => {
  it("小問を足しても、大問を足しても (1)(2)… の形でそろう", () => {
    const { result } = renderEditor(createDefaultDefinition())

    act(() => {
      result.current.actions.addSubQuestion(
        result.current.definition.majorQuestions[0].id
      )
    })
    act(() => {
      result.current.actions.addMajorQuestion()
    })

    expect(
      result.current.definition.majorQuestions.map((majorQuestion) =>
        majorQuestion.subQuestions.map((subQuestion) => subQuestion.label)
      )
    ).toEqual([["(1)", "(2)"], ["(1)"]])
  })
})
