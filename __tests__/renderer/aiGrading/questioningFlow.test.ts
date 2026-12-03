/**
 * 問いかけの画面の流れの純粋な関数（docs/vlm-grading-design.md §3-5・§3-6）。行はすべて作り物。
 */

import { describe, expect, it } from "vitest"

import {
  buildGradingQuestioning,
  KEEP_POINTS_OPTION_KEY,
  SCORING_METHOD_STEP_ID,
} from "@/components/exams/07-score-at-once/AiGrading/utils/gradingQuestions"
import {
  recommendedScoringMethodOf,
  resolveQuestioningStatus,
} from "@/components/exams/07-score-at-once/AiGrading/utils/questioningFlow"
import {
  STAGE2_TEMPLATE_VERSION,
  STAGE2_WITHOUT_ADJUST_TEMPLATE_VERSION,
} from "@/lib/shared/aiGrading/stage2Grouping"

import { makeAttempt, makeRun } from "./helpers/aiGradingRowFixtures"

const EARLY = new Date("2026-10-01T00:00:00.000Z")
const LATE = new Date("2026-10-01T01:00:00.000Z")

const endedGradeRun = makeRun({
  id: "grade-run-1",
  status: "ended",
  createdAt: EARLY,
  attempts: [makeAttempt({ examStudentId: "s1" })],
})

describe("問いかけの前提の状態", () => {
  it("1段目・2段目が走っていればそれを示す", () => {
    expect(
      resolveQuestioningStatus(
        [{ ...endedGradeRun, status: "in_progress" }],
        []
      )
    ).toEqual({ kind: "grading" })
    expect(
      resolveQuestioningStatus(
        [endedGradeRun],
        [{ status: "in_progress", createdAt: LATE, templateVersion: STAGE2_TEMPLATE_VERSION }]
      )
    ).toEqual({ kind: "grouping" })
  })

  it("最後の2段目が失敗していれば、元の1段目から送り直す", () => {
    expect(
      resolveQuestioningStatus(
        [endedGradeRun],
        [
          { status: "ended", createdAt: EARLY, templateVersion: STAGE2_TEMPLATE_VERSION },
          { status: "failed", createdAt: LATE, templateVersion: STAGE2_TEMPLATE_VERSION },
        ]
      )
    ).toEqual({
      kind: "failed",
      gradeRunId: "grade-run-1",
      withoutAdjust: false,
    })
  })

  it("点を加減する選択肢を作らせずに作り直した2段目が失敗したら、送り直しも同じ指示にする", () => {
    expect(
      resolveQuestioningStatus(
        [endedGradeRun],
        [
          { status: "ended", createdAt: EARLY, templateVersion: STAGE2_TEMPLATE_VERSION },
          {
            status: "failed",
            createdAt: LATE,
            templateVersion: STAGE2_WITHOUT_ADJUST_TEMPLATE_VERSION,
          },
        ]
      )
    ).toEqual({
      kind: "failed",
      gradeRunId: "grade-run-1",
      withoutAdjust: true,
    })
  })

  it("最後の1段目のあとに2段目が無ければ作れる。判定が1つも無ければ作れない", () => {
    expect(resolveQuestioningStatus([endedGradeRun], [])).toEqual({
      kind: "notGrouped",
      gradeRunId: "grade-run-1",
    })
    const noJudgement = {
      ...endedGradeRun,
      attempts: [makeAttempt({ examStudentId: "s1", state: "errored" })],
    }
    expect(resolveQuestioningStatus([noJudgement], [])).toEqual({
      kind: "idle",
    })
  })

  it("最後の2段目が終わっていれば問いかけられる", () => {
    expect(
      resolveQuestioningStatus(
        [endedGradeRun],
        [{ status: "ended", createdAt: LATE, templateVersion: STAGE2_TEMPLATE_VERSION }]
      )
    ).toEqual({ kind: "ready" })
  })
})

describe("採点方式の問いの選択肢", () => {
  it("減点方式・加点方式に続けて「正誤方式のまま」（案の作り直し）を出す。推奨にはしない", () => {
    const attempt = makeAttempt({ examStudentId: "s1" })
    const states = buildGradingQuestioning({
      proposalRun: {
        questioningScoringMethod: "",
        rubricProposals: [
          {
            id: "proposal-1",
            runId: "group-run-1",
            label: "単位が無い",
            description: "",
            adviceDraft: "",
            matchedRubricItemId: null,
            matchedRubricItem: null,
            sortOrder: 0,
            createdAt: LATE,
            updatedAt: LATE,
            options: [
              {
                id: "option-1",
                proposalId: "proposal-1",
                effectKind: "adjust",
                pointDelta: -1,
                setStatus: null,
                setScore: null,
                setScaleLevelId: null,
                rationale: "",
                recommended: true,
                sortOrder: 0,
                createdAt: LATE,
                updatedAt: LATE,
              },
            ],
            members: [
              {
                id: "member-1",
                proposalId: "proposal-1",
                attemptId: attempt.id,
                createdAt: LATE,
                updatedAt: LATE,
                attempt,
              },
            ],
            responses: [],
            adviceDrafts: [],
            instructionDrafts: [],
          },
        ],
      },
      sourceGradeRun: null,
      scoringMethod: "points",
      points: 4,
      scaleLevels: [],
    })
    const methodStep = states.find(
      (state) => state.step.id === SCORING_METHOD_STEP_ID
    )?.step
    expect(
      methodStep?.options.map((option) => [
        option.key,
        option.label,
        option.recommended,
      ])
    ).toEqual([
      ["deduction", "減点方式", true],
      ["addition", "加点方式", false],
      [KEEP_POINTS_OPTION_KEY, "正誤方式のまま", false],
    ])
  })
})

describe("採点方式の推奨", () => {
  it("推奨の選択肢が加点のほうが多ければ加点方式、それ以外は減点方式", () => {
    const withDelta = (pointDelta: number) => ({
      options: [
        {
          id: `option-${pointDelta}`,
          proposalId: "proposal",
          effectKind: "adjust",
          pointDelta,
          setStatus: null,
          setScore: null,
          setScaleLevelId: null,
          rationale: "",
          recommended: true,
          sortOrder: 0,
          createdAt: LATE,
          updatedAt: LATE,
        },
      ],
    })
    expect(recommendedScoringMethodOf([withDelta(1), withDelta(2)])).toBe(
      "addition"
    )
    expect(recommendedScoringMethodOf([withDelta(1), withDelta(-1)])).toBe(
      "deduction"
    )
  })
})
