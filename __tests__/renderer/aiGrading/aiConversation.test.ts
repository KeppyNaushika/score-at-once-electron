/**
 * AI採点の会話の組み立て（`utils/aiConversation.ts`）
 *
 * - アプリが AI に送ったことを、送ったとおりに段に分けて書く（最初の回はまとめた段と送信した段、次の回は送信した段）
 * - 同じ回に出た確認は1つの行にまとめる（チャットではタブで横に並べる）
 *
 * 実データは使わない。
 */

import { describe, expect, it } from "vitest"

import {
  chatItemsOf,
  formatChatTime,
  sentSteps,
} from "@/components/exams/07-score-at-once/AiGrading/utils/aiConversation"

import {
  makeConfirmation,
  makeQuestion,
  makeSession,
} from "./helpers/aiQuestionRows"

describe("送ったことの段", () => {
  const base = {
    answerCount: 40,
    sheetCount: 3,
    hasModelAnswerImage: true,
    materialCount: 2,
    hasPolicy: true,
    hasNotes: false,
    isBatch: false,
    model: "claude-opus-5-5",
    usage: {
      inputTokens: 1200,
      outputTokens: 300,
      cacheReadTokens: 0,
      cacheWriteTokens: 5000,
    },
  }

  it("最初の回は、まとめた段と送信した段に分け、塗りつぶし・仮の番号・指示の文・モデル・トークンは詳細に書く", () => {
    const steps = sentSteps({ ...base, isFirstTurn: true, ask: "first" })
    expect(steps.map((step) => [step.text, step.showsCost])).toEqual([
      ["答案 40件を一覧画像 3枚にまとめました", false],
      ["模範解答の画像・資料の画像 2枚・一覧画像 3枚を AI に送信しました", true],
      ["判定できる答案の判定と、先に確かめたいことの確認を頼みました", false],
    ])
    expect(steps[0].details.join("\n")).toContain("氏名欄・番号欄は灰色で塗りつぶしています")
    expect(steps[0].details.join("\n")).toContain("仮の番号（1〜40）")
    expect(steps[1].details).toEqual([
      "指示の文（設問と配点・メモリ）も一緒に送っています。",
      "送信先のモデル：claude-opus-5-5",
      "トークン：入力 1,200・出力 300・キャッシュの読み出し 0・キャッシュへの書き込み 5,000",
    ])
  })

  it("次の回は、会話と判定の一覧を送った段だけで、同じ画像も送ったことは詳細に書く", () => {
    const steps = sentSteps({
      ...base,
      isFirstTurn: false,
      ask: "changes",
      usage: null,
    })
    expect(steps.map((step) => step.text)).toEqual([
      "これまでの会話と今の判定の一覧を AI に送信しました",
      "先生の答えや発言を踏まえて、変わる判定だけを返すよう頼みました",
    ])
    expect(steps[0].details[0]).toBe(
      "前回と同じ模範解答の画像・資料の画像 2枚・一覧画像 3枚も一緒に送っています（前回と同じ部分は、AI 側で読み直しが安く済む仕組みを使っています）。"
    )
  })

  it("残りを任せた回は、すべての答案の判定を頼んだことを件数つきで出す", () => {
    const steps = sentSteps({
      ...base,
      isFirstTurn: false,
      ask: "all",
      usage: null,
    })
    expect(steps.at(-1)?.text).toBe("答案 40件すべての判定を確定するよう頼みました")
  })

  it("最初の回の送り直しは、会話ではなく同じものを送り直したと出す", () => {
    const steps = sentSteps({
      ...base,
      isFirstTurn: false,
      ask: "first",
      usage: null,
    })
    expect(steps[0].text).toBe(
      "模範解答の画像・資料の画像 2枚・一覧画像 3枚を AI に送り直しました"
    )
  })
})

describe("チャットの時刻", () => {
  const now = new Date(2026, 11, 6, 15, 0)
  it("今日なら時刻だけ、ほかの日なら日付を添える", () => {
    expect(formatChatTime(new Date(2026, 11, 6, 9, 5), now)).toBe("9:05")
    expect(formatChatTime(new Date(2026, 11, 5, 14, 32), now)).toBe(
      "12/5 14:32"
    )
  })
})

describe("会話の行", () => {
  it("同じ回に出た確認は1つの行にまとめる", () => {
    const items = chatItemsOf(
      makeSession({
        questions: [
          makeQuestion({
            confirmations: [
              makeConfirmation(),
              makeConfirmation({ id: "confirmation-2", sortOrder: 1 }),
            ],
          }),
        ],
      })
    )
    const groups = items.filter((item) => item.kind === "confirmationGroup")
    expect(groups).toHaveLength(1)
    expect(
      groups[0].kind === "confirmationGroup" && groups[0].confirmations
    ).toHaveLength(2)
  })

  it("確認は、同じ回の返事の文の後に置く（確認は回が終わるより先に保存される）", () => {
    const question = makeQuestion()
    const [request] = question.requests
    const items = chatItemsOf(
      makeSession({
        questions: [
          makeQuestion({
            requests: [
              {
                ...request,
                replyText: "番号1と2を正答にしました。",
                endedAt: new Date("2026-12-01T00:00:02.000Z"),
              },
            ],
            confirmations: [
              makeConfirmation({
                createdAt: new Date("2026-12-01T00:00:01.000Z"),
              }),
            ],
          }),
        ],
      })
    )
    const kinds = items.map((item) => item.kind)
    expect(kinds.indexOf("reply")).toBeLessThan(
      kinds.indexOf("confirmationGroup")
    )
  })
})
