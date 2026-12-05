/**
 * AI が返した採点の方針の案と、今の方針の一覧との違い（画面に出す分だけ）。
 * 変わらない方針は出さない
 */

export type PolicyRevisionChange =
  | { kind: "added"; after: string }
  | { kind: "changed"; policyId: string; before: string; after: string }
  | { kind: "removed"; policyId: string; before: string }

export function policyRevisionChanges(
  currentPolicies: readonly { id: string; text: string }[],
  proposedPolicies: readonly { policyId: string | null; text: string }[]
): PolicyRevisionChange[] {
  const proposedById = new Map(
    proposedPolicies.flatMap((proposed) =>
      proposed.policyId === null ? [] : [[proposed.policyId, proposed.text]]
    )
  )
  const updates = currentPolicies.flatMap((policy): PolicyRevisionChange[] => {
    const after = proposedById.get(policy.id)
    if (after === undefined) {
      return [{ kind: "removed", policyId: policy.id, before: policy.text }]
    }
    return after === policy.text
      ? []
      : [{ kind: "changed", policyId: policy.id, before: policy.text, after }]
  })
  const additions = proposedPolicies.flatMap(
    (proposed): PolicyRevisionChange[] =>
      proposed.policyId === null
        ? [{ kind: "added", after: proposed.text }]
        : []
  )
  return [...updates, ...additions]
}
