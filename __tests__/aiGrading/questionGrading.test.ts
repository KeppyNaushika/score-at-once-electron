/**
 * AI採点の指示・返させる JSON の形・検証（`questionGrading.ts`）
 *
 * - 返させる形は、全事業者が受け付ける共通の書き方だけを使う（全項目 required・余分な項目なし）
 * - 送った番号の判定が1件ずつそろい、点が方式と配点に合うものだけを通す
 * - 確認は、送った番号だけで、選択肢が2〜4個のものだけを通す
 */

import { describe, expect, it } from "vitest"

import type { GradingJsonSchema } from "@/lib/shared/aiGrading/gradingSchema"
import {
  buildConversationTurnText,
  buildQuestionGradingSchema,
  buildQuestionGradingText,
  type QuestionGradingRules,
  validateQuestionGradingResponse,
} from "@/lib/shared/aiGrading/questionGrading"

/** オブジェクトの節がすべて「全項目 required・余分な項目なし」か（入れ子も見る） */
function collectLooseObjects(
  schema: GradingJsonSchema,
  where: string
): string[] {
  const loose: string[] = []
  if (schema.properties) {
    const keys = Object.keys(schema.properties).sort()
    if (
      schema.additionalProperties !== false ||
      JSON.stringify([...(schema.required ?? [])].sort()) !==
        JSON.stringify(keys)
    ) {
      loose.push(where)
    }
    Object.entries(schema.properties).forEach(([key, property]) =>
      loose.push(...collectLooseObjects(property, `${where}.${key}`))
    )
  }
  if (schema.items)
    loose.push(...collectLooseObjects(schema.items, `${where}[]`))
  return loose
}

const POINT_RULES: QuestionGradingRules = {
  scoringMethod: "points",
  points: 5,
  scaleLevelIds: [],
  answerNumbers: [1, 2],
  ask: "first",
  acceptsMethodSuggestion: true,
  partialScoreStep: 0.5,
}

const judgment = (
  answer: number,
  status: string,
  score: number | null = null
) => ({
  answer,
  reading: "x = 2",
  status,
  score,
  scaleLevelId: null,
  reason: "理由",
})

describe("返させる JSON の形", () => {
  it.each(["points", "scale"] as const)(
    "%s の設問: どのオブジェクトも全項目 required・余分な項目なし",
    (scoringMethod) => {
      expect(
        collectLooseObjects(buildQuestionGradingSchema(scoringMethod), "$")
      ).toEqual([])
    }
  )
})

describe("指示の文", () => {
  it("方針・注意は書いたときだけ節を作り、配点を書く", () => {
    const text = buildQuestionGradingText({
      questionLabel: "1-(1)",
      scoringMethod: "points",
      points: 5,
      scaleLevels: [],
      hasModelAnswerImage: true,
      materialCount: 0,
      notes: "",
      policyText: "- 何か書き込みがあれば誤答にする",
      allowMethodSuggestion: false,
      partialScoreStep: 0.5,
    })
    expect(text).toContain("配点は 5 点")
    expect(text).toContain("## 採点の方針")
    expect(text).not.toContain("## 先生の注意")
    // 提案を断っていれば、提案しないよう伝える
    expect(text).toContain("採点方式の変更は提案しません")
  })
})

describe("返ってきた JSON の検証", () => {
  it("全員分の判定と確認をそのまま通す", () => {
    const result = validateQuestionGradingResponse(
      {
        judgments: [judgment(1, "correct"), judgment(2, "partial", 2.5)],
        confirmations: [
          {
            title: "書き直し",
            question: "この1件はどう扱いますか。",
            answers: [2],
            options: [
              {
                label: "部分点にする",
                description: "2.5点と判定します。",
                recommended: true,
                status: "partial",
                score: 2.5,
                scaleLevelId: null,
              },
              {
                label: "保留にする",
                description: "保留にします。",
                recommended: false,
                status: "pending",
                score: null,
                scaleLevelId: null,
              },
            ],
          },
        ],
      },
      POINT_RULES
    )
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.judgments.map((item) => item.partialScore)).toEqual([
      null,
      2.5,
    ])
    expect(result.confirmations[0].answerNumbers).toEqual([2])
  })

  it("配点外の部分点・判定に保留・判定も確認も無い返事は断る（判定の欠けは断らない）", () => {
    const result = validateQuestionGradingResponse(
      { judgments: [judgment(1, "partial", 5.5)], confirmations: [] },
      POINT_RULES
    )
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.reasons.join("\n")).toContain("部分点は")
    // 判定の欠けは、判定待ちとして残るので断らない
    expect(
      validateQuestionGradingResponse(
        { judgments: [judgment(1, "correct")], confirmations: [] },
        POINT_RULES
      ).ok
    ).toBe(true)
    // 最初の回で判定も確認も無ければ、何も進まないので断る
    const empty = validateQuestionGradingResponse(
      { judgments: [], confirmations: [] },
      POINT_RULES
    )
    expect(!empty.ok && empty.reasons).toEqual(["判定も確認もありません"])

    const pending = validateQuestionGradingResponse(
      {
        judgments: [judgment(1, "pending"), judgment(2, "correct")],
        confirmations: [],
      },
      POINT_RULES
    )
    expect(pending.ok).toBe(false)
  })

  it("類型方式では、送った一覧の類型だけを通す", () => {
    const rules: QuestionGradingRules = {
      ...POINT_RULES,
      scoringMethod: "scale",
      points: null,
      scaleLevelIds: ["level-a"],
      answerNumbers: [1],
    }
    const ok = validateQuestionGradingResponse(
      {
        judgments: [{ ...judgment(1, "evaluated"), scaleLevelId: "level-a" }],
        confirmations: [],
      },
      rules
    )
    expect(ok.ok).toBe(true)
    const unknown = validateQuestionGradingResponse(
      {
        judgments: [{ ...judgment(1, "evaluated"), scaleLevelId: "level-x" }],
        confirmations: [],
      },
      rules
    )
    expect(unknown.ok).toBe(false)
  })

  it("すべての判定を頼んだ回（残りは任せる）は、確認を受け付けず、判定の欠けを断る", () => {
    const result = validateQuestionGradingResponse(
      {
        judgments: [judgment(1, "correct"), judgment(2, "correct")],
        confirmations: [{ title: "", question: "", answers: [1], options: [] }],
      },
      { ...POINT_RULES, ask: "all" }
    )
    expect(result.ok).toBe(false)
    const missing = validateQuestionGradingResponse(
      { judgments: [judgment(1, "correct")], confirmations: [] },
      { ...POINT_RULES, ask: "all" }
    )
    expect(!missing.ok && missing.reasons).toEqual([
      "判定が無い番号があります: 2",
    ])
    expect(
      validateQuestionGradingResponse(
        {
          judgments: [judgment(1, "correct"), judgment(2, "correct")],
          confirmations: [],
        },
        { ...POINT_RULES, ask: "all" }
      ).ok
    ).toBe(true)
  })
  it("採点方式の提案は、今と違う方式のときだけ受け取り、断っていれば受け取らない", () => {
    const base = {
      judgments: [judgment(1, "correct"), judgment(2, "correct")],
      confirmations: [],
    }
    const suggested = validateQuestionGradingResponse(
      {
        ...base,
        suggestedScoringMethod: "scale",
        suggestionReason: "答え方が数通りに分かれている",
      },
      POINT_RULES
    )
    expect(suggested.ok && suggested.methodSuggestion).toEqual({
      method: "scale",
      reason: "答え方が数通りに分かれている",
    })
    const same = validateQuestionGradingResponse(
      { ...base, suggestedScoringMethod: "points", suggestionReason: "" },
      POINT_RULES
    )
    expect(same.ok && same.methodSuggestion).toBeNull()
    const refused = validateQuestionGradingResponse(
      { ...base, suggestedScoringMethod: "scale", suggestionReason: "x" },
      { ...POINT_RULES, acceptsMethodSuggestion: false }
    )
    expect(refused.ok && refused.methodSuggestion).toBeNull()
  })
  it("部分点は設問の刻みの倍数だけを受け取る", () => {
    const response = {
      judgments: [judgment(1, "partial", 2.5), judgment(2, "correct")],
      confirmations: [],
    }
    expect(validateQuestionGradingResponse(response, POINT_RULES).ok).toBe(true)
    const result = validateQuestionGradingResponse(response, {
      ...POINT_RULES,
      partialScoreStep: 1,
    })
    expect(result.ok).toBe(false)
    expect(!result.ok && result.reasons.join("\n")).toContain("1 点刻み")
  })

  it("先に聞くことにした答案は判定が無くてよい。2回目からは変わった判定だけでよい", () => {
    const blockingConfirmation = {
      title: "正答の範囲",
      question: "この1件はどう扱いますか。",
      answers: [2],
      blocking: true,
      options: [
        {
          label: "正答にする",
          description: "正答と判定します。",
          recommended: true,
          status: "correct",
          score: null,
          scaleLevelId: null,
        },
        {
          label: "誤答にする",
          description: "誤答と判定します。",
          recommended: false,
          status: "incorrect",
          score: null,
          scaleLevelId: null,
        },
      ],
    }
    const first = validateQuestionGradingResponse(
      {
        message: "番号2は先に確かめます。",
        judgments: [judgment(1, "correct")],
        confirmations: [blockingConfirmation],
      },
      POINT_RULES
    )
    expect(first.ok && first.confirmations[0].blocking).toBe(true)
    expect(first.ok && first.message).toBe("番号2は先に確かめます。")
    // 先に聞くことにして、判定をまだ1件も付けなくてもよい（聞くのが先か判定が先かは AI が決める）
    expect(
      validateQuestionGradingResponse(
        { judgments: [], confirmations: [blockingConfirmation] },
        POINT_RULES
      ).ok
    ).toBe(true)
    // 2回目からは、変わった判定だけでよい
    expect(
      validateQuestionGradingResponse(
        { judgments: [], confirmations: [] },
        { ...POINT_RULES, ask: "changes" }
      ).ok
    ).toBe(true)
  })

  it("会話の次の回の文に、これまでの会話・今の判定・任せた論点の扱いを入れる", () => {
    const text = buildConversationTurnText({
      entries: [
        { kind: "ai", text: "答え方が2通りに分かれています。" },
        {
          kind: "question",
          title: "片方の解",
          questionText: "この2件はどう扱いますか。",
          answerNumbers: [2, 3],
          blocking: true,
        },
        { kind: "answer", title: "片方の解", answer: "AI に任せる" },
        { kind: "teacher", text: "誤字は1字まで許す" },
      ],
      currentVerdicts: [
        { answerNumber: 1, verdictLabel: "正答", provisional: false },
        { answerNumber: 2, verdictLabel: null, provisional: false },
        { answerNumber: 3, verdictLabel: "部分点 2点", provisional: true },
      ],
      ask: "changes",
      answerCount: 3,
    })
    expect(text).toContain("あなたの確認「片方の解」（先に詰める論点）")
    expect(text).toContain("先生: 誤字は1字まで許す")
    expect(text).toContain("番号 2: まだ判定していない")
    expect(text).toContain("番号 3: 部分点 2点（仮）")
    expect(
      buildConversationTurnText({
        entries: [],
        currentVerdicts: [],
        ask: "all",
        answerCount: 3,
      })
    ).toContain("番号 1〜3 のすべての答案の判定を judgments に返して")
  })

  it("部分点0点・配点と同じ部分点は、誤答・正答と別の判定として受け取る（配点を超える点・負の点は断る）", () => {
    const zero = validateQuestionGradingResponse(
      {
        judgments: [judgment(1, "partial", 0), judgment(2, "incorrect")],
        confirmations: [],
      },
      POINT_RULES
    )
    expect(
      zero.ok && zero.judgments.map((item) => [item.status, item.partialScore])
    ).toEqual([
      ["partial", 0],
      ["incorrect", null],
    ])
    const full = validateQuestionGradingResponse(
      {
        judgments: [judgment(1, "partial", 5), judgment(2, "correct")],
        confirmations: [],
      },
      POINT_RULES
    )
    expect(
      full.ok && full.judgments.map((item) => [item.status, item.partialScore])
    ).toEqual([
      ["partial", 5],
      ["correct", null],
    ])
    expect(
      validateQuestionGradingResponse(
        {
          judgments: [judgment(1, "partial", -1), judgment(2, "correct")],
          confirmations: [],
        },
        POINT_RULES
      ).ok
    ).toBe(false)
  })
})
