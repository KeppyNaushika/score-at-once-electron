"use client"

import { useQuery } from "@tanstack/react-query"

import { aiGradingPoliciesQuery } from "@/queries/aiGrading"

import { AiPolicyChat } from "./AiPolicyChat"
import { AiPolicyList } from "./AiPolicyList"

/**
 * メモリ（先生ごとの採点の決まり）。AI採点を始めるときに選んで添える決まりの一覧。
 * 先生がその場で編集するか、AI に変更を依頼する（AI の案は先生が適用するまで反映しない）
 */
export function AiPolicyMemoryTab() {
  const { data: policies = [] } = useQuery(aiGradingPoliciesQuery())
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <AiPolicyList policies={policies} />
      <AiPolicyChat policies={policies} />
    </div>
  )
}
