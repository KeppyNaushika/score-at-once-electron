import { describe, expect, it } from "vitest"

import { policyRevisionChanges } from "@/app/(app)/ai-grading/utils/policyRevisionDiff"

describe("policyRevisionChanges", () => {
  it("変わらない方針は出さず、編集・削除・追加だけを出す", () => {
    expect(
      policyRevisionChanges(
        [
          { id: "p1", text: "A" },
          { id: "p2", text: "B" },
          { id: "p3", text: "C" },
        ],
        [
          { policyId: "p1", text: "A" },
          { policyId: "p2", text: "B2" },
          { policyId: null, text: "D" },
        ]
      )
    ).toEqual([
      { kind: "changed", policyId: "p2", before: "B", after: "B2" },
      { kind: "removed", policyId: "p3", before: "C" },
      { kind: "added", after: "D" },
    ])
  })
})
