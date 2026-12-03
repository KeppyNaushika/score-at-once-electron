/**
 * 問いかけの流れ（docs/vlm-grading-design.md §3-5・§11-4）: 1問ずつのカードで答え、決めたことを
 * 上に積み、最後に見直して確定する。AI採点と AIチェックで同じもの。
 *
 * - ↑↓ で選び、Enter で決めて並びの次の問いへ（答えてある問いも飛ばさない。最後の問いからは見直しへ）。
 *   選択肢のクリックは焦点を移すだけ（決めない）
 * - 「次へ」（Ctrl/⌘+Enter）は Enter と同じく決めて次へ、「戻る」（Ctrl/⌘+Shift+Enter）で前の問いへ。
 *   このふたつのキーは、問いかけのタブを開いている間いつでも効く（選択の場面を Esc で抜けていても、
 *   「その他」の欄の中でも、自分で採点の最中でも。ダイアログ・部分点の入力欄を開いている間は効かない）
 * - 選択肢の並びは、問いの選択肢 →「自分で採点する」→「その他：再採点を指示する」
 * - 「自分で採点する」を持つ問いでは、どの選択肢に焦点があっても、答案に自分で点を付けられる。
 *   問いの答案を選び（答案の移動のキー・中央の一覧のクリック。⌘/Ctrl・Shift+クリック・全選択でまとめても）、
 *   採点キーか採点ボタンで点を付ける。**自分で付けた点が1つでもある問いは、自分で採点として決める。**
 *   付けていない答案には提案の点（焦点のある選択肢の点。「自分で採点する」の上なら推奨の点）を自分の点として入れるので、
 *   採点キーを押していない答案も一緒に採点に反映できる（`decisionOfEntry`）。点を1つも付けていなければ選択肢どおり
 *   （「自分で採点する」の上では進めない）。↑↓ で選択肢を移っても、付けた点はその問いの間は残る（「その他」で決めたときは使わない）
 * - 「その他」へ移ると欄に入る。欄の中は `useOtherInstructionKeys`。欄の文は1打鍵ごとに、案ごと・教員ごとの行へ書く
 *   （デバウンスも `onBlur` 確定も置かない。入力中の文字は `useEditingText` が手元に持ち、欄を抜けたら覚えを捨てる）
 * - 案の問いには助言の欄がある（クリックで入る。Esc で抜ける）。直した文は1打鍵ごとに書く（`useQuestioningAdvice`）
 *
 * 決めたことは下書きとして AI の層へすぐ書く（読み込み直しても消えない）。教員の採点はここでは書かない。
 * 持つのは利用者の選択（開いている問い・焦点・自分で採点の焦点と付けた点・入力中の欄の文字）だけで、問いと答え・欄の文は届いた行から導く。
 */

import { useEffect, useRef, useState } from "react"

import { useChoiceScene } from "@/components/exams/07-score-at-once/hooks/useChoiceScene"
import { useSceneCommand } from "@/components/exams/07-score-at-once/hooks/useCommand"
import { useEditingText } from "@/hooks/useEditingText"

import {
  nextStepId,
  previousStepId,
  resolveOpenedStepId,
} from "../utils/questioningReview"
import {
  handScoresOf,
  isSameDecision,
  manualDecisionWith,
  type QuestioningDecision,
  type QuestioningScore,
  type QuestioningStep,
  type QuestioningStepState,
} from "../utils/questioningSteps"
import { useQuestioningAdvice } from "./useQuestioningAdvice"

/** 入力中の文字の欄の名前（useEditingText の鍵） */
const INSTRUCTION_FIELD = "instruction"

/** 開いているもの。null は自動（答えていない最初の問い。無ければ見直し） */
type OpenedEntry = { kind: "step"; stepId: string } | { kind: "review" }

/** 自分で採点の焦点（選んでいる答案。複数のこともある）と付けた点 */
interface ManualDraft {
  stepId: string
  selectedIds: ReadonlySet<string>
  scores: ReadonlyMap<string, QuestioningScore>
}

/** その問いの自分で採点（いまの途中があればそれ、無ければ先頭の答案を選び、決めた答えの付けた点から始める） */
function manualDraftFrom(
  draft: ManualDraft | null,
  state: QuestioningStepState
): ManualDraft {
  if (draft?.stepId === state.step.id) return draft
  const firstMember = state.step.members[0]
  return {
    stepId: state.step.id,
    selectedIds: new Set(firstMember ? [firstMember.examStudentId] : []),
    scores: handScoresOf(state.decision),
  }
}

/** 選択肢の並びの1つ */
export type QuestioningEntry =
  | { kind: "option"; optionIndex: number }
  | { kind: "manual" }
  | { kind: "other" }

/** 問いの選択肢の並び */
function entriesOf(step: QuestioningStep): QuestioningEntry[] {
  return [
    ...step.options.map((_option, optionIndex) => ({
      kind: "option" as const,
      optionIndex,
    })),
    ...(step.allowsManual ? [{ kind: "manual" as const }] : []),
    ...(step.allowsInstruction ? [{ kind: "other" as const }] : []),
  ]
}

/** 問いを開いたときに焦点を置く位置: いまの答え、無ければ推奨 */
function initialFocusOf(state: QuestioningStepState): number {
  const entries = entriesOf(state.step)
  const { decision, step } = state
  const decidedIndex = entries.findIndex((entry) => {
    if (!decision) return false
    if (entry.kind === "option") {
      return (
        decision.kind === "option" &&
        step.options[entry.optionIndex]?.key === decision.optionKey
      )
    }
    return entry.kind === "manual"
      ? decision.kind === "manual"
      : decision.kind === "instruction"
  })
  if (decidedIndex >= 0) return decidedIndex
  return Math.max(
    0,
    step.options.findIndex((option) => option.recommended)
  )
}

/**
 * 選択肢の並びの1つで決めたとしたときの答え（「その他」は欄の文が要るので null）。
 * 自分で付けた点（`handScores`）が1つでもあれば自分で採点にし、付けていない答案には提案の点を入れる
 *
 * @param proposalScoresOf その選択肢で付く点（受験者 → 点。点を付けない選択肢なら空）
 */
export function decisionOfEntry(
  step: QuestioningStep,
  entry: QuestioningEntry,
  handScores: ReadonlyMap<string, QuestioningScore>,
  proposalScoresOf: (
    step: QuestioningStep,
    optionKey: string
  ) => ReadonlyMap<string, QuestioningScore>
): QuestioningDecision | null {
  switch (entry.kind) {
    case "option": {
      const option = step.options[entry.optionIndex]
      if (!option) return null
      return handScores.size > 0
        ? manualDecisionWith(proposalScoresOf(step, option.key), handScores)
        : { kind: "option", optionKey: option.key }
    }
    case "manual": {
      const recommended = step.options.find((option) => option.recommended)
      return manualDecisionWith(
        recommended ? proposalScoresOf(step, recommended.key) : new Map(),
        handScores
      )
    }
    case "other":
      return null
  }
}

interface UseQuestioningFlowOptions {
  states: readonly QuestioningStepState[]
  /** 決めたことを下書きとして書く */
  persistDecision: (
    step: QuestioningStep,
    decision: QuestioningDecision
  ) => Promise<unknown>
  /** 助言の欄の文を書く（1打鍵ごと） */
  persistAdviceText: (step: QuestioningStep, adviceText: string) => void
  /** 「その他」の欄の文を書く（1打鍵ごと） */
  persistInstructionText: (
    step: QuestioningStep,
    instructionText: string
  ) => void
  /** 「その他」の欄の文を捨てる（確定のとき、「その他」を選んでいない問い） */
  discardInstructionTexts: (steps: readonly QuestioningStep[]) => void
  /** その選択肢で付く提案の点（受験者 → 点。自分で採点の付けていない答案に入れる） */
  proposalScoresOf: (
    step: QuestioningStep,
    optionKey: string
  ) => ReadonlyMap<string, QuestioningScore>
  /** キーを効かせるか（問いかけのタブを開いているあいだだけ） */
  isEnabled: boolean
  /**
   * 問いかけの組（AI採点か AIチェックか）。変わったら、開いている問い・自分で採点の途中を
   * 捨てて、答えていない最初の問いから始める
   */
  scopeKey: string
}

export function useQuestioningFlow({
  states,
  persistDecision,
  persistAdviceText,
  persistInstructionText,
  discardInstructionTexts,
  proposalScoresOf,
  isEnabled,
  scopeKey,
}: UseQuestioningFlowOptions) {
  const [opened, setOpened] = useState<OpenedEntry | null>(null)
  const [manual, setManual] = useState<ManualDraft | null>(null)
  const otherText = useEditingText()
  const otherTextRef = useRef<HTMLTextAreaElement | null>(null)
  const [openedScope, setOpenedScope] = useState(scopeKey)
  if (openedScope !== scopeKey) {
    setOpenedScope(scopeKey)
    setOpened(null)
    setManual(null)
  }

  const currentStepId =
    opened?.kind === "review"
      ? null
      : resolveOpenedStepId(
          states,
          opened?.kind === "step" ? opened.stepId : null
        )
  const currentState =
    states.find((state) => state.step.id === currentStepId) ?? null
  const entries = currentState ? entriesOf(currentState.step) : []

  const leaveOtherText = () => otherTextRef.current?.blur()

  const open = (entry: OpenedEntry) => {
    leaveOtherText()
    adviceTextRef.current?.blur()
    setOpened(entry)
  }
  const openStep = (stepId: string) => open({ kind: "step", stepId })
  const openReview = () => open({ kind: "review" })

  /**
   * 「その他」の欄の文。入力中ならその文字、そうでなければ書いてある行の文、行が無ければ
   * 決めた再採点への指示（無ければ ""）
   */
  const otherTextOf = (stepId: string): string => {
    const state = states.find((candidate) => candidate.step.id === stepId)
    const decidedText =
      state?.decision?.kind === "instruction" ? state.decision.text : ""
    return otherText.textOf(
      stepId,
      INSTRUCTION_FIELD,
      state?.step.instructionDraft ?? decidedText
    )
  }
  /** 1打鍵ごと: 手元に覚えて、すぐ書く */
  const setOtherText = (stepId: string, text: string) => {
    const state = states.find((candidate) => candidate.step.id === stepId)
    if (!state?.step.allowsInstruction) return
    otherText.remember(stepId, INSTRUCTION_FIELD, text)
    persistInstructionText(state.step, text)
  }
  /** 欄を抜けた: 入力中の覚えを捨てる（書き込みではない） */
  const forgetOtherText = (stepId: string) =>
    otherText.forgetField(stepId, INSTRUCTION_FIELD)

  const persist = (
    state: QuestioningStepState,
    decision: QuestioningDecision
  ) => {
    void persistDecision(state.step, decision).catch(() => {
      // 失敗の通知は MutationCache のトーストが出す
    })
  }
  const advice = useQuestioningAdvice({
    states,
    persistAdviceText,
    reopenDecision: persist,
  })
  const { adviceTextRef } = advice

  /** 決めて、並びの次の問いへ（最後の問いなら見直しへ） */
  const decideWith = (
    state: QuestioningStepState,
    decision: QuestioningDecision
  ) => {
    if (!isSameDecision(state.decision, decision)) persist(state, decision)
    setManual(null)
    const nextId = nextStepId(states, state.step.id)
    if (nextId) openStep(nextId)
    else openReview()
  }

  const manualOf = (state: QuestioningStepState): ManualDraft =>
    manualDraftFrom(manual, state)

  const confirm = (focusedIndex: number) => {
    if (!currentState) return
    const entry = entries[focusedIndex]
    if (!entry) return
    switch (entry.kind) {
      case "option":
      case "manual": {
        const handScores = manualOf(currentState).scores
        // 「自分で採点する」の上で自分の点が1つも無ければ進めない（nextBlockedReason）
        if (entry.kind === "manual" && handScores.size === 0) return
        const decision = decisionOfEntry(
          currentState.step,
          entry,
          handScores,
          proposalScoresOf
        )
        if (decision) decideWith(currentState, decision)
        return
      }
      case "other": {
        const text = otherTextOf(currentState.step.id).trim()
        if (text === "") {
          otherTextRef.current?.focus()
          return
        }
        leaveOtherText()
        decideWith(currentState, { kind: "instruction", text })
      }
    }
  }

  const goToPrevious = () => {
    const previousId = previousStepId(states, currentStepId)
    if (previousId) {
      setManual(null)
      openStep(previousId)
    }
  }

  const choiceScene = useChoiceScene({
    entryCount: entries.length,
    usesNumberKeys: false,
    onSelect: () => undefined,
    onConfirm: confirm,
    isEnabled,
  })
  const { open: openScene, setFocusedIndex, focusedIndex } = choiceScene

  /** 「次へ」: 焦点のある選択肢で、Enter と同じく決めて次へ */
  const goToNext = () => confirm(focusedIndex)

  // 次へ・戻るのキーは選択の場面の外でも効かせる（場面に入っていなくても、欄の中でも）
  const moveCondition = isEnabled ? undefined : "false"
  useSceneCommand("choice.nextQuestion", goToNext, {
    scene: "questioning",
    condition: moveCondition,
    metadata: { title: "次へ（問いかけ）", category: "選択の場面" },
  })
  useSceneCommand("choice.prevQuestion", goToPrevious, {
    scene: "questioning",
    condition: moveCondition,
    metadata: { title: "戻る（問いかけ）", category: "選択の場面" },
  })

  // 問いかけのタブを開いているあいだは選択の場面に入れておく（Esc で抜け、Space で戻る）
  useEffect(() => {
    if (isEnabled) openScene()
  }, [isEnabled, scopeKey, openScene])

  // 問いが変わったら、焦点をいまの答え（無ければ推奨）に置く
  const [focusedFor, setFocusedFor] = useState<string | null>(null)
  if (currentStepId !== focusedFor) {
    setFocusedFor(currentStepId)
    if (currentState) setFocusedIndex(initialFocusOf(currentState))
  }

  const focusedEntry = entries[focusedIndex] ?? null
  // 「その他」へ移ったら欄に入る
  const isOtherFocused = focusedEntry?.kind === "other"
  useEffect(() => {
    if (isOtherFocused) otherTextRef.current?.focus()
  }, [isOtherFocused, currentStepId])

  /** 自分で採点できるか（いまの問いが「自分で採点する」を持ち、答案がある）。できる間は焦点の答案が常にある */
  const canScoreManually =
    currentState !== null &&
    currentState.step.allowsManual &&
    currentState.step.members.length > 0
  const manualDraft = currentState ? manualOf(currentState) : null

  /**
   * 自分で採点の途中を変える。続けて何度も呼ばれる（Shift+クリックは範囲の答案を1つずつ足す）ので、
   * 前の変更の上に積む
   */
  const updateManual = (
    change: (draft: ManualDraft, memberIds: readonly string[]) => ManualDraft
  ) => {
    if (!currentState) return
    const state = currentState
    const memberIds = state.step.members.map((member) => member.examStudentId)
    setManual((prev) => change(manualDraftFrom(prev, state), memberIds))
  }
  /** 焦点を1つ前・後の答案へ（選んでいる答案のうち並びの先頭から数え、1つだけを選ぶ） */
  const moveManualCursor = (step: -1 | 1) =>
    updateManual((draft, memberIds) => {
      const anchorIndex = memberIds.findIndex((memberId) =>
        draft.selectedIds.has(memberId)
      )
      const nextIndex = Math.max(
        0,
        Math.min(anchorIndex + step, memberIds.length - 1)
      )
      return { ...draft, selectedIds: new Set([memberIds[nextIndex]]) }
    })
  /**
   * その答案（受験者）を選びに足す・外す（中央の一覧の ⌘/Ctrl・Shift+クリック）。
   * 問いの外の答案は選ばない。最後の1つは外さない（焦点の答案が無くならないように）
   */
  const selectManualAnswer = (examStudentId: string, isSelected: boolean) =>
    updateManual((draft, memberIds) => {
      if (!memberIds.includes(examStudentId)) return draft
      const selectedIds = new Set(draft.selectedIds)
      if (isSelected) selectedIds.add(examStudentId)
      else selectedIds.delete(examStudentId)
      return selectedIds.size > 0 ? { ...draft, selectedIds } : draft
    })
  /** 選びをその答案たちに置き換える（クリック・ドラッグ・全選択・一覧の移動）。問いの外の答案は除く */
  const replaceManualSelection = (examStudentIds: Iterable<string>) =>
    updateManual((draft, memberIds) => {
      const wanted = new Set(examStudentIds)
      const selectedIds = new Set(
        memberIds.filter((memberId) => wanted.has(memberId))
      )
      return selectedIds.size > 0 ? { ...draft, selectedIds } : draft
    })
  /** 選んでいる答案に点を付ける（1件だけなら次の答案へ進む）。選択肢の焦点は動かさない */
  const scoreManualSelection = (
    scoreOf: (examStudentId: string) => QuestioningScore
  ) => {
    if (!canScoreManually) return
    updateManual((draft, memberIds) => {
      const scores = new Map(draft.scores)
      draft.selectedIds.forEach((examStudentId) =>
        scores.set(examStudentId, scoreOf(examStudentId))
      )
      if (draft.selectedIds.size !== 1) return { ...draft, scores }
      const [selectedId] = draft.selectedIds
      const nextIndex = Math.min(
        memberIds.indexOf(selectedId) + 1,
        memberIds.length - 1
      )
      return { ...draft, scores, selectedIds: new Set([memberIds[nextIndex]]) }
    })
  }

  /** 「次へ」を押せない理由（「その他」で欄が空・「自分で採点する」で点が1つも無いとき）。押せるなら null */
  const nextBlockedReason = (() => {
    if (!currentState) return null
    if (isOtherFocused && otherTextOf(currentState.step.id).trim() === "") {
      return "「その他」を選んでいるときは、指示を書くと次へ進めます。"
    }
    if (focusedEntry?.kind === "manual" && manualDraft?.scores.size === 0) {
      return "採点キーか採点ボタンで答案に点を付けると次へ進めます。"
    }
    return null
  })()
  const canGoToPrevious = previousStepId(states, currentStepId) !== null

  /** 「その他」の欄の1行目で ↑：欄を抜けて上の選択肢へ */
  const leaveOtherTextUpward = () => {
    leaveOtherText()
    setFocusedIndex(Math.max(0, focusedIndex - 1))
  }

  /** 見直しの「確定する」のとき: 「その他」を選んでいない問いの欄の文を捨てる（書いてある行も消す） */
  const discardUnusedOtherTexts = () => {
    const unusedStates = states.filter(
      (state) =>
        state.step.allowsInstruction && state.decision?.kind !== "instruction"
    )
    unusedStates.forEach((state) => forgetOtherText(state.step.id))
    const stepsWithDraft = unusedStates
      .map((state) => state.step)
      .filter((step) => step.instructionDraft !== null)
    if (stepsWithDraft.length > 0) discardInstructionTexts(stepsWithDraft)
  }

  return {
    currentState,
    isReviewOpen: currentState === null,
    entries,
    focusedIndex,
    setFocusedIndex,
    confirm,
    goToNext,
    nextBlockedReason,
    goToPrevious,
    canGoToPrevious,
    openStep,
    openReview,
    canScoreManually,
    manualDraft,
    moveManualCursor,
    selectManualAnswer,
    replaceManualSelection,
    scoreManualSelection,
    otherTextRef,
    otherTextOf,
    adviceTextRef,
    adviceTextOf: advice.adviceTextOf,
    changeAdviceText: advice.changeAdviceText,
    leaveAdviceText: advice.leaveAdviceText,
    setOtherText,
    forgetOtherText,
    leaveOtherTextUpward,
    discardUnusedOtherTexts,
  }
}

export type QuestioningFlow = ReturnType<typeof useQuestioningFlow>
