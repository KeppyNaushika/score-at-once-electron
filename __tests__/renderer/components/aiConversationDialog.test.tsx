// @vitest-environment jsdom
/**
 * AI採点の会話のモーダル（docs/vlm-grading-design.md §3-4b）
 *
 * - 見た目はチャットアプリ: AI の発言は本文、先生の発言は右の吹き出し、入力欄は下に常にある
 * - 確認には返信の候補（選択肢・AI に任せる・この論点はこだわる・その他）で答え、答えは後から変更できる
 * - 入力欄の発言は回の全設問（または名指した設問）へ送る。「その他」を選ぶと、入力欄の文がその確認への答えになる
 * - 答えても完了せず、最後の「AI提案を画面で見る」で AI提案を完了する（メモリへの反映は会話の中で知らせる。§3-4c）
 * - AI が判断している設問は、その様子（段階・判定の数）を出す
 *
 * 実データは使わない。
 */

import "../setup"

import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { AiConversationDialog } from "@/components/exams/07-score-at-once/AiGrading/AiConversationDialog"
import type { AiGradingSessionRow } from "@/queries/aiGrading"
import type { QuestionAnswerRegionRow } from "@/queries/cropRegion"
import type { AiGradingStreamProgress } from "@/types/aiGrading.types"
import type { StudentAnswerImageWithExamPageAndStudent } from "@/types/prismaExtensions"

import { createQueryWrapper } from "../../helpers/queryWrapper"
import {
  makeConfirmation,
  makeQuestion,
  makeSession,
} from "../aiGrading/helpers/aiQuestionRows"
import { makeStudentAnswerImage } from "../helpers/scoringRowFixtures"

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

// 答案の切り出しは canvas で描くので、ここでは置き換える
vi.mock(
  "@/components/exams/07-score-at-once/ScoringMain/CroppedAnswerImage",
  () => ({ default: () => <div data-testid="answer-crop" /> })
)

const aiGrading = {
  chooseOption: vi.fn(async () => undefined),
  answerOther: vi.fn(async () => undefined),
  delegateConfirmation: vi.fn(async () => undefined),
  insistConfirmation: vi.fn(async () => undefined),
  sendMessage: vi.fn(async () => undefined),
  delegateRest: vi.fn(async () => undefined),
  completeProposals: vi.fn(async () => undefined),
  dismissMethodSuggestion: vi.fn(async () => undefined),
  addToMemory: vi.fn(async () => undefined),
  applyMemoryUpdate: vi.fn(async () => undefined),
  dismissMemoryUpdate: vi.fn(async () => undefined),
  listSessions: vi.fn(async () => []),
  listMyUsage: vi.fn(async () => []),
  listPolicies: vi.fn(async () => []),
}

beforeEach(() => {
  vi.clearAllMocks()
  Element.prototype.scrollIntoView = () => {}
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

const FIXED_DATE = new Date("2026-12-01T00:00:00.000Z")

/** 設問の採点領域（答案の切り出しに使う） */
const QUESTION_REGION: QuestionAnswerRegionRow = {
  id: "crop-region-1",
  examPageId: "exam-page-1",
  label: "1-(1)",
  type: "QUESTION_ANSWER",
  x: 0.1,
  y: 0.1,
  width: 0.5,
  height: 0.2,
  points: 5,
  orderIndex: 0,
  scoringMethod: "points",
  scoreScaleId: null,
  omrRowsUnordered: false,
  createdAt: FIXED_DATE,
  updatedAt: FIXED_DATE,
  examPage: {
    id: "exam-page-1",
    examId: "exam-1",
    pageNumber: 1,
    imagePath: "master/page1.png",
    pageSize: "A4",
    createdAt: FIXED_DATE,
    updatedAt: FIXED_DATE,
  },
  cropSubtotals: [],
}

function renderDialog(
  session: AiGradingSessionRow,
  streams: ReadonlyMap<string, AiGradingStreamProgress> = new Map(),
  studentAnswerImages: StudentAnswerImageWithExamPageAndStudent[] = []
) {
  const onOpenChange = vi.fn()
  render(
    <AiConversationDialog
      open
      onOpenChange={onOpenChange}
      examId="exam-1"
      session={session}
      cropRegionsById={new Map([[QUESTION_REGION.id, QUESTION_REGION]])}
      studentAnswerImages={studentAnswerImages}
      streams={streams}
    />,
    { wrapper: createQueryWrapper() }
  )
  return { onOpenChange }
}

const withReply = (
  question: ReturnType<typeof makeQuestion>,
  replyText: string
) => ({
  ...question,
  requests: question.requests.map((request) => ({
    ...request,
    replyText,
    inputTokens: 100_000,
    outputTokens: 20_000,
  })),
})

describe("確認に答える", () => {
  it("選択肢を1行に1つ（番号・名前・何と判定するか）並べ、最後に「その他」、下に任せる・こだわるを置く。選ぶと答えを送る", async () => {
    const user = userEvent.setup()
    renderDialog(
      makeSession({
        questions: [makeQuestion({ confirmations: [makeConfirmation()] })],
      })
    )
    const options = screen.getByRole("list", {
      name: "「書き直した答案」の選択肢",
    })
    const labels = within(options)
      .getAllByRole("button")
      .map((button) => button.textContent ?? "")
    expect(labels[0]).toContain("1最後の答えで正答にするおすすめ")
    expect(labels[0]).toContain("最後に書いた答えを正答と判定します。")
    expect(labels[1]).toContain("2部分点にする")
    expect(labels[1]).toContain("2点と判定します。")
    expect(labels[2]).toContain("3その他")
    expect(screen.getByRole("button", { name: "AI に任せる" })).toBeInTheDocument()
    expect(
      screen.getByRole("button", { name: "この論点はこだわる" })
    ).toBeInTheDocument()

    await user.click(
      within(options).getByRole("button", { name: /部分点にする/ })
    )
    await waitFor(() =>
      expect(aiGrading.chooseOption).toHaveBeenCalledWith({
        confirmationId: "confirmation-1",
        optionId: "confirmation-1-option-2",
      })
    )
    expect(aiGrading.completeProposals).not.toHaveBeenCalled()
  })

  it("「AI に任せる」「この論点はこだわる」を送る", async () => {
    const user = userEvent.setup()
    renderDialog(
      makeSession({
        questions: [makeQuestion({ confirmations: [makeConfirmation()] })],
      })
    )
    await user.click(screen.getByRole("button", { name: "AI に任せる" }))
    await waitFor(() =>
      expect(aiGrading.delegateConfirmation).toHaveBeenCalledWith(
        "confirmation-1"
      )
    )
    await user.click(screen.getByRole("button", { name: "この論点はこだわる" }))
    await waitFor(() =>
      expect(aiGrading.insistConfirmation).toHaveBeenCalledWith(
        "confirmation-1"
      )
    )
  })

  it("「その他」は行の中に入力欄が開き、書いた扱いで答える", async () => {
    const user = userEvent.setup()
    renderDialog(
      makeSession({
        questions: [makeQuestion({ confirmations: [makeConfirmation()] })],
      })
    )
    await user.click(screen.getByRole("button", { name: /その他/ }))
    await user.type(
      screen.getByRole("textbox", { name: "「書き直した答案」への答え" }),
      "解が片方なら誤答{Enter}"
    )
    await waitFor(() =>
      expect(aiGrading.answerOther).toHaveBeenCalledWith({
        confirmationId: "confirmation-1",
        otherText: "解が片方なら誤答",
      })
    )
    expect(aiGrading.sendMessage).not.toHaveBeenCalled()
  })

  it("「残りは AI に任せる」を送る", async () => {
    const user = userEvent.setup()
    renderDialog(
      makeSession({
        questions: [makeQuestion({ confirmations: [makeConfirmation()] })],
      })
    )
    await user.click(screen.getByRole("button", { name: "残りは AI に任せる" }))
    await waitFor(() =>
      expect(aiGrading.delegateRest).toHaveBeenCalledWith("session-1")
    )
  })
})

describe("会話", () => {
  it("入力欄の発言は、回の全設問へ送る", async () => {
    const user = userEvent.setup()
    renderDialog(makeSession())
    await user.type(
      screen.getByRole("textbox", { name: "AI への発言" }),
      "誤字は1字まで許す{Enter}"
    )
    await waitFor(() =>
      expect(aiGrading.sendMessage).toHaveBeenCalledWith({
        sessionId: "session-1",
        questionId: null,
        text: "誤字は1字まで許す",
      })
    )
  })

  it("答えは右の吹き出しに一覧で残り、候補を押し直せば答えを変えられる", async () => {
    const user = userEvent.setup()
    renderDialog(
      makeSession({
        questions: [makeQuestion({ confirmations: [answeredConfirmation()] })],
      })
    )
    expect(
      screen.getByRole("list", { name: "確認への答え" })
    ).toHaveTextContent("部分点にする")
    const chosen = screen.getByRole("button", { name: /部分点にする/ })
    expect(chosen).toHaveAttribute("aria-pressed", "true")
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

  it("答えていない確認は入力欄の上の「答え待ち」に並び（先に詰める論点が先）、チャットには問いだけを残す", async () => {
    const user = userEvent.setup()
    const first = makeConfirmation()
    const second = makeConfirmation({
      id: "confirmation-2",
      title: "単位の付け忘れ",
      sortOrder: 1,
      blocking: true,
    })
    renderDialog(
      makeSession({
        questions: [makeQuestion({ confirmations: [first, second] })],
      })
    )
    const pending = screen.getByRole("region", { name: "答え待ちの確認" })
    const tabs = within(pending).getAllByRole("tab")
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      "単位の付け忘れ",
      "書き直した答案",
    ])
    expect(tabs[0]).toHaveAttribute("aria-selected", "true")
    // 答える場所は答え待ちの欄だけ（チャットの記録には選択肢を出さない）
    expect(screen.getAllByRole("button", { name: "AI に任せる" })).toHaveLength(1)
    expect(screen.getByText("答え待ち")).toBeInTheDocument()
    await user.click(within(pending).getByRole("button", { name: "AI に任せる" }))
    await waitFor(() =>
      expect(aiGrading.delegateConfirmation).toHaveBeenCalledWith(
        "confirmation-2"
      )
    )
  })

  it("答えた確認は答え待ちから消え、チャットの記録で答えを変えられる", () => {
    const second = makeConfirmation({
      id: "confirmation-2",
      title: "単位の付け忘れ",
      sortOrder: 1,
    })
    renderDialog(
      makeSession({
        questions: [
          makeQuestion({ confirmations: [answeredConfirmation(), second] }),
        ],
      })
    )
    const pending = screen.getByRole("region", { name: "答え待ちの確認" })
    expect(
      within(pending)
        .getAllByRole("tab")
        .map((tab) => tab.textContent)
    ).toEqual(["単位の付け忘れ"])
    // 答えた確認の選択肢はチャットに残る（押し直せば答えを変えられる）
    expect(screen.getAllByRole("button", { name: "AI に任せる" })).toHaveLength(2)
  })

  it("AI の返事に判定の概要を添え、料金は送信した段の右に出す", async () => {
    renderDialog(
      makeSession({
        questions: [withReply(makeQuestion(), "答え方は1通りでした。")],
      })
    )
    expect(screen.getByText("答え方は1通りでした。")).toBeInTheDocument()
    expect(screen.getByText("判定 2件（正答 2件）")).toBeInTheDocument()
    // 料金は、AI に送信した段の右に時刻と並べて出す
    // （入力 10万 × $5/百万 + 出力 2万 × $25/百万 = $1.00）
    const sendStep = screen
      .getAllByTestId("ai-sent-step")
      .find((step) => step.textContent?.includes("AI に送信しました"))
    await waitFor(() => expect(sendStep).toHaveTextContent("$1.00"))
  })

  it("答え終えたら「AI提案を画面で見る」で完了する", async () => {
    const user = userEvent.setup()
    const { onOpenChange } = renderDialog(
      makeSession({
        questions: [makeQuestion({ confirmations: [answeredConfirmation()] })],
      })
    )
    await user.click(screen.getByRole("button", { name: "AI提案を画面で見る" }))
    await waitFor(() =>
      expect(aiGrading.completeProposals).toHaveBeenCalledWith(["question-1"])
    )
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })
})

describe("メモリ", () => {
  const teacherMessage = {
    id: "message-1",
    sessionId: "session-1",
    questionId: null,
    text: "誤字は1字まで許す",
    createdAt: ANSWERED_AT,
    updatedAt: ANSWERED_AT,
  }
  const memoryUpdate = (
    overrides: Partial<AiGradingSessionRow["memoryUpdates"][number]>
  ): AiGradingSessionRow["memoryUpdates"][number] => ({
    id: "memory-1",
    sessionId: "session-1",
    status: "proposed",
    mode: "ask",
    trigger: "ai",
    sourceText: "誤字は1字まで許す",
    replyText: "",
    errorMessage: "",
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    endedAt: ANSWERED_AT,
    createdAt: ANSWERED_AT,
    updatedAt: ANSWERED_AT,
    changes: [
      {
        id: "change-1",
        updateId: "memory-1",
        policyId: null,
        beforeText: "",
        afterText: "記述の問題では、誤字は1字まで許す",
        sortOrder: 0,
        createdAt: ANSWERED_AT,
        updatedAt: ANSWERED_AT,
      },
    ],
    ...overrides,
  })

  it("発言を右クリックして「この発言をメモリに追加」を選ぶと、その発言をメモリに送る", async () => {
    const user = userEvent.setup()
    renderDialog(makeSession({ messages: [teacherMessage] }))
    await user.pointer({
      keys: "[MouseRight]",
      target: screen.getByText("誤字は1字まで許す"),
    })
    await user.click(
      await screen.findByRole("menuitem", { name: "この発言をメモリに追加" })
    )
    await waitFor(() =>
      expect(aiGrading.addToMemory).toHaveBeenCalledWith({
        sessionId: "session-1",
        text: "誤字は1字まで許す",
        questionId: null,
      })
    )
  })

  it("確認への答えを右クリックして「この答えをメモリに追加」を選ぶと、問い・答え・選んだ選択肢の説明を1つの文にして送る", async () => {
    const user = userEvent.setup()
    renderDialog(
      makeSession({
        questions: [makeQuestion({ confirmations: [answeredConfirmation()] })],
      })
    )
    await user.pointer({
      keys: "[MouseRight]",
      target: screen.getByRole("list", { name: "確認への答え" }),
    })
    await user.click(
      await screen.findByRole("menuitem", { name: "この答えをメモリに追加" })
    )
    await waitFor(() =>
      expect(aiGrading.addToMemory).toHaveBeenCalledWith(
        expect.objectContaining({
          text: "この1件はどう扱いますか。（書き直した答案）→ 部分点にする（2点と判定します。）",
        })
      )
    )
  })

  it("追加するか聞く見直しは、案と「追加する」「追加しない」を出す", async () => {
    const user = userEvent.setup()
    renderDialog(makeSession({ memoryUpdates: [memoryUpdate({})] }))
    const row = screen.getByTestId("ai-memory-update")
    expect(row).toHaveTextContent("メモリに追加しますか？")
    expect(row).toHaveTextContent("「記述の問題では、誤字は1字まで許す」")
    await user.click(within(row).getByRole("button", { name: "追加する" }))
    await waitFor(() =>
      expect(aiGrading.applyMemoryUpdate).toHaveBeenCalledWith("memory-1")
    )
  })

  it("自動で反映した見直しは「メモリに追加しました」と知らせ、ボタンは出さない", () => {
    renderDialog(
      makeSession({
        memoryUpdates: [memoryUpdate({ status: "applied", mode: "auto" })],
      })
    )
    const row = screen.getByTestId("ai-memory-update")
    expect(row).toHaveTextContent("メモリに追加しました")
    expect(within(row).queryByRole("button")).toBeNull()
  })

  it("AI が挙げて変えることが無かった見直しは、チャットに出さない", () => {
    renderDialog(
      makeSession({
        memoryUpdates: [memoryUpdate({ status: "none", changes: [] })],
      })
    )
    expect(screen.queryByTestId("ai-memory-update")).toBeNull()
  })
})

describe("画像", () => {
  it("AI が説明で触れた答案を、送ったときの番号と生徒の名前つきで吹き出しに並べる（番号を生徒へ戻すのはアプリ）", () => {
    const question = withReply(makeQuestion(), "番号2の答案は片方の解だけです。")
    renderDialog(
      makeSession({
        questions: [
          {
            ...question,
            requests: question.requests.map((request) => ({
              ...request,
              replyAnswers: [
                {
                  id: "reply-answer-1",
                  requestId: request.id,
                  examStudentId: "exam-student-2",
                  sortOrder: 0,
                  createdAt: FIXED_DATE,
                  updatedAt: FIXED_DATE,
                },
              ],
            })),
          },
        ],
      }),
      new Map(),
      [makeStudentAnswerImage("exam-student-2")]
    )
    const shown = screen.getByRole("list", { name: "説明で触れた答案" })
    expect(within(shown).getAllByRole("listitem")).toHaveLength(1)
    expect(within(shown).getByText("2")).toBeInTheDocument()
    expect(within(shown).getByText("生徒 exam-student-2")).toBeInTheDocument()
  })

  it("答案の画像を押すと、拡大して見られる", async () => {
    const user = userEvent.setup()
    renderDialog(
      makeSession({
        questions: [makeQuestion({ confirmations: [makeConfirmation()] })],
      }),
      new Map(),
      [makeStudentAnswerImage("exam-student-1")]
    )
    await user.click(
      screen.getByRole("button", { name: "生徒 exam-student-1の答案を拡大" })
    )
    expect(
      await screen.findByRole("heading", { name: "番号 1・生徒 exam-student-1" })
    ).toBeInTheDocument()
  })
})

describe("判断の様子", () => {
  it("AI が判定を書いている途中なら、書き終えた数を出す", () => {
    const question = makeQuestion({ status: "judging", judgments: [] })
    renderDialog(
      makeSession({
        questions: [
          {
            ...question,
            requests: question.requests.map((request) => ({
              ...request,
              status: "in_progress",
              endedAt: null,
            })),
          },
        ],
      }),
      new Map([
        [
          "request-1",
          { requestId: "request-1", phase: "writing", judgedCount: 1 },
        ],
      ])
    )
    const status = screen.getByRole("status", { name: "1-(1) の進み具合" })
    expect(status).toHaveTextContent("判定を書いています（1件）")
    expect(status).toHaveTextContent("答案 2件")
  })
})
