/**
 * AI採点の回の設問の行（renderer が受け取る形）を合成する。実データは使わない。
 */

import type {
  AiGradingConfirmationRow,
  AiGradingQuestionRow,
} from "@/components/exams/07-score-at-once/AiGrading/utils/aiProposals"
import type { AiGradingSessionRow } from "@/queries/aiGrading"

const FIXED_DATE = new Date("2026-12-01T00:00:00.000Z")
export const QUESTION_CROP_REGION_ID = "crop-region-1"
export const QUESTION_EXAM_PAGE_ID = "exam-page-1"

export function makeJudgment(
  examStudentId: string,
  overrides: Partial<AiGradingQuestionRow["judgments"][number]> = {}
): AiGradingQuestionRow["judgments"][number] {
  return {
    id: `judgment-${examStudentId}-${overrides.requestId ?? "request-1"}`,
    questionId: "question-1",
    requestId: "request-1",
    examStudentId,
    status: "correct",
    partialScore: null,
    scaleLevelId: null,
    reading: "x = 2, 3",
    reason: "模範解答と同じ答え。",
    provisional: false,
    createdAt: FIXED_DATE,
    updatedAt: FIXED_DATE,
    ...overrides,
  }
}

export function makeConfirmation(
  overrides: Partial<AiGradingConfirmationRow> = {}
): AiGradingConfirmationRow {
  const id = overrides.id ?? "confirmation-1"
  return {
    id,
    questionId: "question-1",
    requestId: "request-1",
    title: "書き直した答案",
    questionText: "この1件はどう扱いますか。",
    sortOrder: 0,
    otherText: "",
    answeredAt: null,
    blocking: false,
    delegatedAt: null,
    insistedAt: null,
    createdAt: FIXED_DATE,
    updatedAt: FIXED_DATE,
    options: [
      {
        id: `${id}-option-1`,
        confirmationId: id,
        label: "最後の答えで正答にする",
        description: "最後に書いた答えを正答と判定します。",
        recommended: true,
        chosen: false,
        setStatus: "correct",
        setScore: null,
        setScaleLevelId: null,
        sortOrder: 0,
        createdAt: FIXED_DATE,
        updatedAt: FIXED_DATE,
      },
      {
        id: `${id}-option-2`,
        confirmationId: id,
        label: "部分点にする",
        description: "2点と判定します。",
        recommended: false,
        chosen: false,
        setStatus: "partial",
        setScore: 2,
        setScaleLevelId: null,
        sortOrder: 1,
        createdAt: FIXED_DATE,
        updatedAt: FIXED_DATE,
      },
    ],
    members: [
      {
        id: `${id}-member-1`,
        confirmationId: id,
        examStudentId: "exam-student-1",
        createdAt: FIXED_DATE,
        updatedAt: FIXED_DATE,
      },
    ],
    ...overrides,
  }
}

export function makeQuestion(
  overrides: Partial<AiGradingQuestionRow> = {}
): AiGradingQuestionRow {
  return {
    id: "question-1",
    sessionId: "session-1",
    cropRegionId: QUESTION_CROP_REGION_ID,
    status: "judged",
    points: 5,
    scoringMethod: "points",
    sortOrder: 0,
    errorMessage: "",
    adoptedAt: null,
    suggestedScoringMethod: "",
    suggestionReason: "",
    suggestionDismissedAt: null,
    proposalCompletedAt: null,
    partialScoreStep: 1,
    createdAt: FIXED_DATE,
    updatedAt: FIXED_DATE,
    cropRegion: {
      id: QUESTION_CROP_REGION_ID,
      examPageId: QUESTION_EXAM_PAGE_ID,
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
      scoreScale: null,
    },
    requests: [
      {
        id: "request-1",
        questionId: "question-1",
        kind: "judge",
        status: "ended",
        externalBatchId: null,
        submittedClientId: "client",
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        errorMessage: "",
        replyText: "",
        replyAnswers: [],
        sheetCount: 1,
        ask: "first",
        endedAt: FIXED_DATE,
        createdAt: FIXED_DATE,
        updatedAt: FIXED_DATE,
        answers: ["exam-student-1", "exam-student-2"].map(
          (examStudentId, index) => ({
            id: `request-answer-${examStudentId}`,
            requestId: "request-1",
            examStudentId,
            answerNumber: index + 1,
            createdAt: FIXED_DATE,
            updatedAt: FIXED_DATE,
          })
        ),
      },
    ],
    judgments: [makeJudgment("exam-student-1"), makeJudgment("exam-student-2")],
    confirmations: [],
    ...overrides,
  }
}

/** AI採点の回の行（設問・先生の発言を渡す） */
export function makeSession(
  overrides: Partial<AiGradingSessionRow> = {}
): AiGradingSessionRow {
  return {
    id: "session-1",
    examId: "exam-1",
    userId: "user-1",
    provider: "anthropic",
    model: "claude-opus-5-5",
    effort: "medium",
    mode: "realtime",
    notes: "",
    policyText: "",
    allowMethodSuggestion: true,
    createdAt: FIXED_DATE,
    updatedAt: FIXED_DATE,
    materials: [],
    messages: [],
    memoryUpdates: [],
    questions: [makeQuestion()],
    ...overrides,
  }
}
