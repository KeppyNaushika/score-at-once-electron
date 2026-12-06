import { column, table, value } from "../codeRefBuilders"
import type { GlossaryCategory } from "../types"

const AI_TYPES = "src/types/aiGrading.types.ts"

export const AI_GRADING_TERM_IDS = [
  "aiGrading",
  "aiGradingSession",
  "aiGradingPolicy",
  "aiGradingJudgment",
  "aiGradingConfirmation",
] as const
export type AiGradingTermId = (typeof AI_GRADING_TERM_IDS)[number]

export const AI_GRADING_CATEGORY: GlossaryCategory<AiGradingTermId> = {
  id: "aiGrading",
  termIds: AI_GRADING_TERM_IDS,
  codeRefs: {
    aiGrading: [table("AiGradingSession"), table("AiGradingJudgment")],
    aiGradingSession: [
      table("AiGradingSession"),
      column("AiGradingSession", "mode"),
      table("AiGradingQuestion"),
      value("AiGradingQuestion", "status", "rejudging", AI_TYPES),
    ],
    aiGradingPolicy: [
      table("AiGradingPolicy"),
      column("AiGradingSession", "policyText"),
      table("AiGradingMemoryUpdate"),
      table("AiGradingMemoryChange"),
    ],
    aiGradingJudgment: [
      table("AiGradingJudgment"),
      column("AiGradingJudgment", "reason"),
    ],
    aiGradingConfirmation: [
      table("AiGradingConfirmation"),
      table("AiGradingConfirmationOption"),
      column("AiGradingConfirmation", "otherText"),
    ],
  },
}
