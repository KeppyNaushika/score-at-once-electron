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
  acceptsConfirmations: true,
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

  it("判定の無い番号・配点外の部分点・判定に保留は断る", () => {
    const result = validateQuestionGradingResponse(
      { judgments: [judgment(1, "partial", 5)], confirmations: [] },
      POINT_RULES
    )
    expect(result.ok).toBe(false)
    if (result.ok) return
    // 部分点が配点外の判定は判定として数えない
    expect(result.reasons.join("\n")).toContain(
      "判定が無い番号があります: 1・2"
    )
    expect(result.reasons.join("\n")).toContain("部分点は")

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

  it("判断し直しでは確認を受け付けない", () => {
    const result = validateQuestionGradingResponse(
      {
        judgments: [judgment(1, "correct"), judgment(2, "correct")],
        confirmations: [{ title: "", question: "", answers: [1], options: [] }],
      },
      { ...POINT_RULES, acceptsConfirmations: false }
    )
    expect(result.ok).toBe(false)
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
})
