/**
 * AI採点の回の行から、設問の状態と答案ごとの AI提案を読む（`aiProposals.ts`）
 *
 * - 確認に答えていなければ確認待ち、全部答えれば AI提案あり、反映すれば反映済み
 * - 新しい依頼の判定が効く（「その他」で判断し直した判定）
 * - 確認で選んだ選択肢の判定が、確認に出した答案の判定に優先する
 */

import { describe, expect, it } from "vitest"

import {
  phaseOfQuestion,
  proposalsOfQuestion,
  verdictLabel,
} from "@/components/exams/07-score-at-once/AiGrading/utils/aiProposals"

import {
  makeConfirmation,
  makeJudgment,
  makeQuestion,
} from "./helpers/aiQuestionRows"

describe("設問の状態", () => {
  it("判断中・失敗・確認待ち・確認の完了待ち・AI提案あり・反映済み", () => {
    expect(phaseOfQuestion(makeQuestion({ status: "judging" })).kind).toBe(
      "running"
    )
    expect(
      phaseOfQuestion(makeQuestion({ status: "failed", errorMessage: "x" }))
    ).toEqual({ kind: "failed", errorMessage: "x" })
    expect(
      phaseOfQuestion(makeQuestion({ confirmations: [makeConfirmation()] }))
    ).toEqual({ kind: "confirming", unansweredCount: 1 })
    // 答え終えても、「AI提案を画面で見る」で完了するまでは確認待ち
    expect(
      phaseOfQuestion(
        makeQuestion({
          confirmations: [makeConfirmation({ answeredAt: new Date() })],
        })
      )
    ).toEqual({ kind: "confirming", unansweredCount: 0 })
    expect(
      phaseOfQuestion(
        makeQuestion({
          confirmations: [makeConfirmation({ answeredAt: new Date() })],
          proposalCompletedAt: new Date(),
        })
      ).kind
    ).toBe("proposed")
    // 確認の無い設問は、判断を終えればそのまま AI提案あり
    expect(phaseOfQuestion(makeQuestion()).kind).toBe("proposed")
    expect(
      phaseOfQuestion(makeQuestion({ adoptedAt: new Date() })).kind
    ).toBe("adopted")
  })
})

describe("答案ごとの AI提案", () => {
  it("新しい依頼の判定が効く", () => {
    const question = makeQuestion({
      requests: [
        ...makeQuestion().requests,
        { ...makeQuestion().requests[0], id: "request-2", kind: "rejudge" },
      ],
      judgments: [
        makeJudgment("exam-student-1"),
        makeJudgment("exam-student-1", {
          requestId: "request-2",
          status: "incorrect",
          reason: "解が片方しかない。",
        }),
      ],
    })
    const proposal = proposalsOfQuestion(question).get("exam-student-1")
    expect(proposal?.status).toBe("incorrect")
    expect(proposal?.reason).toBe("解が片方しかない。")
  })

  it("確認で選んだ選択肢の判定が、確認に出した答案の判定に優先する", () => {
    const confirmation = makeConfirmation({ answeredAt: new Date() })
    confirmation.options[1].chosen = true
    const proposals = proposalsOfQuestion(
      makeQuestion({ confirmations: [confirmation] })
    )
    expect(proposals.get("exam-student-1")).toMatchObject({
      status: "partial",
      partialScore: 2,
      decidedByConfirmation: true,
    })
    expect(proposals.get("exam-student-2")?.decidedByConfirmation).toBe(false)
  })

  it("判定の言い方", () => {
    expect(
      verdictLabel(
        { status: "partial", partialScore: 2, scaleLevelId: null },
        []
      )
    ).toBe("部分点 2点")
    expect(
      verdictLabel(
        { status: "evaluated", partialScore: null, scaleLevelId: "level-a" },
        [{ id: "level-a", label: "A" }]
      )
    ).toBe("類型 A")
  })
})
