/**
 * 採点の方針の書き直しを AI に頼む（docs/vlm-grading-design.md §11）。Electron に依存しない。
 *
 * 送るのは方針の文と先生の頼みだけ（答案・生徒・試験の情報は送らない）。
 * 返すのは案だけで、DB には書かない（保存は先生が適用したときの `applyAiGradingPolicyRevision`）。
 * 送信先・モデル・Effort は「既定値」の設定を使う。
 */

import * as crypto from "node:crypto"

import {
  buildPolicyRevisionText,
  POLICY_REVISION_SCHEMA,
  POLICY_REVISION_SYSTEM_TEXT,
  type PolicyRevisionTurn,
  validatePolicyRevisionResponse,
} from "@/lib/shared/aiGrading/policyRevision"

import { toJsonSchemaObject } from "./gradingRequestFactory"
import type { AiGradingSettings } from "./providerCredentialStore"
import type { GradingProvider, GradingProviderId } from "./providers/types"

const POLICY_REVISION_MAX_OUTPUT_TOKENS = 8000

/** AI の案。policyId は元にした方針の id（新しい方針は null） */
export interface PolicyRevisionProposal {
  reply: string
  policies: { policyId: string | null; text: string }[]
}

export async function requestPolicyRevision(input: {
  policies: readonly { id: string; text: string }[]
  request: string
  history: readonly PolicyRevisionTurn[]
  settings: Pick<
    AiGradingSettings,
    "defaultProvider" | "defaultModels" | "defaultEffort"
  >
  resolveProvider: (providerId: GradingProviderId) => Promise<GradingProvider>
  signal: AbortSignal
}): Promise<PolicyRevisionProposal> {
  const request = input.request.trim()
  if (request === "") throw new Error("依頼内容を入力してください")
  const provider = await input.resolveProvider(input.settings.defaultProvider)
  const response = await provider.grade(
    {
      customId: crypto.randomUUID(),
      model: input.settings.defaultModels[input.settings.defaultProvider],
      effort: input.settings.defaultEffort,
      maxOutputTokens: POLICY_REVISION_MAX_OUTPUT_TOKENS,
      systemText: POLICY_REVISION_SYSTEM_TEXT,
      fixedParts: [],
      variableParts: [
        {
          kind: "text",
          text: buildPolicyRevisionText({
            policyTexts: input.policies.map((policy) => policy.text),
            request,
            history: input.history,
          }),
        },
      ],
      cacheFixedParts: false,
      outputSchema: toJsonSchemaObject(POLICY_REVISION_SCHEMA),
      outputSchemaName: "policy_revision",
    },
    input.signal
  )
  if (response.stop !== "completed") {
    throw new Error(
      response.errorMessage || "AI から返事を受け取れませんでした"
    )
  }
  const validation = validatePolicyRevisionResponse(
    response.parsedJson,
    input.policies.length
  )
  if (!validation.ok) throw new Error(validation.reason)
  return {
    reply: validation.reply,
    policies: validation.policies.map((revised) => ({
      policyId:
        revised.policyIndex === null
          ? null
          : input.policies[revised.policyIndex].id,
      text: revised.text,
    })),
  }
}
