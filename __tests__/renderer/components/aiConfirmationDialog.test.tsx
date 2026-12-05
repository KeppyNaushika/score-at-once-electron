// @vitest-environment jsdom
/**
 * AI採点の確認のモーダル（docs/vlm-grading-design.md §3-4）
 *
 * - 確認は Claude Code の選択肢の形（おすすめは先頭、最後に「その他」）で出し、選ぶと答えを送る
 * - 「その他」は書いた扱いを送り、AI に判断し直させる
 * - やり取りはチャットの形で残り、答えは後から変更できる
 * - 答えても完了せず、最後の「AI提案を画面で見る」で AI提案を完了する（方針に加えるかもそこで選ぶ）
 * - AI が判断している設問は、その様子（段階・判定の数）を出す
 *
 * 実データは使わない。
 */

import "../setup"

import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { AiConfirmationDialog } from "@/components/exams/07-score-at-once/AiGrading/AiConfirmationDialog"
import type { AiGradingStreamProgress } from "@/types/aiGrading.types"

import { createQueryWrapper } from "../../helpers/queryWrapper"
import {
  makeConfirmation,
  makeQuestion,
} from "../aiGrading/helpers/aiQuestionRows"

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

// 答案の切り出しは canvas で描くので、ここでは置き換える
vi.mock(
  "@/components/exams/07-score-at-once/ScoringMain/CroppedAnswerImage",
  () => ({ default: () => <div data-testid="answer-crop" /> })
)

const aiGrading = {
  chooseOption: vi.fn(async () => undefined),
  answerOther: vi.fn(async () => undefined),
  completeProposals: vi.fn(async () => undefined),
  createPolicy: vi.fn(async (text: string) => ({ id: "policy-1", text })),
  adopt: vi.fn(async () => undefined),
  listSessions: vi.fn(async () => []),
  listMyUsage: vi.fn(async () => []),
  listPolicies: vi.fn(async () => []),
}

beforeEach(() => {
  vi.clearAllMocks()
  Object.defineProperty(window, "electronAPI", {
    value: {
      aiGrading,
      aiProvider: {
        getPricing: vi.fn(async () => ({
          modelPrices: [
            {
              provider: "anthropic",
              model: "claude-opus-5-5",
              inputPerMillionUsd: 5,
              outputPerMillionUsd: 25,
              cacheReadPerMillionUsd: 0.5,
              cacheWrite5mPerMillionUsd: 6.25,
              cacheWrite1hPerMillionUsd: 10,
            },
          ],
          batchPricePercents: { anthropic: 50, openai: null },
        })),
      },
    },
    writable: true,
    configurable: true,
  })
})

const ANSWERED_AT = new Date("2026-12-02T00:00:00.000Z")

/** 選択肢の2つ目（部分点）で答えてある確認 */
const answeredConfirmation = () => {
  const confirmation = makeConfirmation({ answeredAt: ANSWERED_AT })
  return {
    ...confirmation,
    options: confirmation.options.map((option, index) => ({
      ...option,
      chosen: index === 1,
    })),
  }
}

function renderDialog(
  questions: Parameters<typeof AiConfirmationDialog>[0]["questions"],
  streams: ReadonlyMap<string, AiGradingStreamProgress> = new Map()
) {
  const onOpenChange = vi.fn()
  render(
    <AiConfirmationDialog
      open
      onOpenChange={onOpenChange}
      examId="exam-1"
      questions={questions}
      cropRegionsById={new Map()}
      studentAnswerImages={[]}
      streams={streams}
      costTarget={{
        provider: "anthropic",
        model: "claude-opus-5-5",
        mode: "realtime",
      }}
    />,
    { wrapper: createQueryWrapper() }
  )
  return { onOpenChange }
}

describe("確認に答える", () => {
  it("選択肢を選ぶと答えを送り、おすすめが先頭で最後に「その他」がある。答えただけでは完了しない", async () => {
    const user = userEvent.setup()
    renderDialog([makeQuestion({ confirmations: [makeConfirmation()] })])

    const options = within(screen.getByRole("list", { name: "選択肢" }))
      .getAllByRole("button")
      .map((button) => button.textContent ?? "")
    expect(options[0]).toContain("最後の答えで正答にする（おすすめ）")
    expect(options.at(-1)).toContain("その他")

    await user.click(screen.getByRole("button", { name: /部分点にする/ }))
    await waitFor(() =>
      expect(aiGrading.chooseOption).toHaveBeenCalledWith({
        confirmationId: "confirmation-1",
        optionId: "confirmation-1-option-2",
      })
    )
    expect(aiGrading.completeProposals).not.toHaveBeenCalled()
  })

  it("「その他」は書いた扱いを送る", async () => {
    const user = userEvent.setup()
    renderDialog([makeQuestion({ confirmations: [makeConfirmation()] })])

    await user.click(screen.getByRole("button", { name: /その他/ }))
    await user.type(
      screen.getByRole("textbox", { name: "採点での扱い" }),
      "解が片方なら誤答"
    )
    await user.click(
      screen.getByRole("button", { name: "この扱いで判断し直す" })
    )
    await waitFor(() =>
      expect(aiGrading.answerOther).toHaveBeenCalledWith({
        confirmationId: "confirmation-1",
        otherText: "解が片方なら誤答",
      })
    )
  })
})

describe("やり取りの履歴", () => {
  it("答えは吹き出しで残り、「変更」で選び直せる", async () => {
    const user = userEvent.setup()
    renderDialog([makeQuestion({ confirmations: [answeredConfirmation()] })])

    expect(screen.queryByRole("list", { name: "選択肢" })).toBeNull()
    await user.click(
      screen.getByRole("button", { name: "「部分点にする」の答えを変更" })
    )
    await user.click(
      screen.getByRole("button", { name: /最後の答えで正答にする/ })
    )
    await waitFor(() =>
      expect(aiGrading.chooseOption).toHaveBeenCalledWith({
        confirmationId: "confirmation-1",
        optionId: "confirmation-1-option-1",
      })
    )
  })

  it("答え終えたら「AI提案を画面で見る」で完了し、選んだ扱いを方針に加える", async () => {
    const user = userEvent.setup()
    const { onOpenChange } = renderDialog([
      makeQuestion({ confirmations: [answeredConfirmation()] }),
    ])

    await user.click(
      screen.getByRole("checkbox", { name: /部分点にする/ })
    )
    await user.click(screen.getByRole("button", { name: "AI提案を画面で見る" }))
    await waitFor(() =>
      expect(aiGrading.completeProposals).toHaveBeenCalledWith(["question-1"])
    )
    await waitFor(() =>
      expect(aiGrading.createPolicy).toHaveBeenCalledWith("部分点にする")
    )
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it("確認が無くても、判定の概要と費用の概算をチャットで伝える", async () => {
    const question = makeQuestion()
    renderDialog([
      {
        ...question,
        requests: question.requests.map((request) => ({
          ...request,
          inputTokens: 100_000,
          outputTokens: 20_000,
        })),
      },
    ])
    expect(
      screen.getByText(/2件を判定しました：正答 2件。確認することはありません。/)
    ).toBeInTheDocument()
    // 入力 10万 × $5/百万 + 出力 2万 × $25/百万 = $1.00
    expect(await screen.findByText("費用の概算 $1.00")).toBeInTheDocument()
    // 何をしたかを伝え、最後に回のまとめを出す
    expect(
      screen.getByText("答案 2件を一覧画像にまとめ、AI に送りました。")
    ).toBeInTheDocument()
    expect(screen.getByTestId("ai-session-summary")).toHaveTextContent(
      "1問のうち 1問の判定が終わりました（答案 2件・費用の概算 $1.00）。"
    )
  })

  it("採点方式の変更の提案は、判定の後に問いとして出し、「今の方式のままにする」で閉じる", async () => {
    const user = userEvent.setup()
    const dismissMethodSuggestion = vi.fn(async () => undefined)
    Object.assign(aiGrading, { dismissMethodSuggestion })
    renderDialog([
      makeQuestion({
        suggestedScoringMethod: "scale",
        suggestionReason: "答え方が数通りに分かれている",
      }),
    ])
    expect(
      screen.getByText("この設問は類型方式のほうが判断しやすいかもしれません")
    ).toBeInTheDocument()
    await user.click(
      screen.getByRole("button", { name: "今の方式のままにする" })
    )
    await waitFor(() =>
      expect(dismissMethodSuggestion).toHaveBeenCalledWith("question-1")
    )
  })
})

describe("判断の様子", () => {
  it("AI が判定を書いている途中なら、書き終えた数を出す", () => {
    const question = makeQuestion({ status: "judging", judgments: [] })
    const inProgress = {
      ...question,
      requests: question.requests.map((request) => ({
        ...request,
        status: "in_progress",
        endedAt: null,
      })),
    }
    renderDialog(
      [inProgress],
      new Map([
        [
          "request-1",
          { requestId: "request-1", phase: "writing", judgedCount: 1 },
        ],
      ])
    )
    const status = screen.getByRole("status", { name: "1-(1) の進み具合" })
    expect(status).toHaveTextContent("判定を書いています 1／2件")
    expect(status).toHaveTextContent("答案 2件")
    expect(
      screen.getByRole("button", { name: "閉じて待つ" })
    ).toBeInTheDocument()
  })
})
