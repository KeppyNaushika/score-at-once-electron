/**
 * 採点の方針（先生ごとのメモリ）を AI に書き直させる。
 *
 * - 送るのは方針の文と先生の頼みだけ（id・答案・生徒は送らない）
 * - AI の案の番号を方針の id へ戻す。知らない番号・同じ方針の2度使い・空の文は受け取らない
 * - 適用は一覧ごとまとめて（消す・直す・足す・並べ替え）。頼んだ後に一覧が変わっていたら適用しない
 *
 * 外部へは何も送らない（偽の事業者）。
 */

import * as path from "path"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

const TEST_DB_PATH = path.resolve(__dirname, "../../data/test-database.db")

vi.mock("../../electron-src/lib/prisma/client", async () => {
  const { getTestPrismaClient } = await import("../helpers/testPrismaClient")
  return {
    default: getTestPrismaClient(),
    getPrismaClient: () => getTestPrismaClient(),
  }
})

import { requestPolicyRevision } from "@/electron-src/lib/aiGrading/policyRevisionRequest"
import {
  applyAiGradingPolicyRevision,
  createAiGradingPolicy,
  listAiGradingPolicies,
} from "@/electron-src/lib/prisma/aiGradingSession"
import { validatePolicyRevisionResponse } from "@/lib/shared/aiGrading/policyRevision"

import {
  cleanupTestDatabase,
  createPrismaClientForPath,
  disconnectTestPrisma,
} from "../helpers/testPrismaClient"
import {
  completedResponse,
  createFakeProvider,
} from "./helpers/aiGradingFixture"

const testPrisma = createPrismaClientForPath(TEST_DB_PATH)

const SETTINGS = {
  defaultProvider: "anthropic" as const,
  defaultModels: { anthropic: "claude-opus-5-5", openai: "gpt-5.5" },
  defaultEffort: "medium" as const,
}

let userId: string

beforeEach(async () => {
  await cleanupTestDatabase()
  const user = await testPrisma.user.create({
    data: { username: "teacher", name: "先生" },
  })
  userId = user.id
})

afterAll(async () => {
  await disconnectTestPrisma()
})

describe("validatePolicyRevisionResponse", () => {
  it("番号は 0 を新しい方針、1 からを今の方針の添字にする", () => {
    expect(
      validatePolicyRevisionResponse(
        {
          reply: "まとめました",
          policies: [
            { basedOn: 2, text: "b" },
            { basedOn: 0, text: "new" },
          ],
        },
        2
      )
    ).toEqual({
      ok: true,
      reply: "まとめました",
      policies: [
        { policyIndex: 1, text: "b" },
        { policyIndex: null, text: "new" },
      ],
    })
  })

  it.each([
    ["範囲の外", [{ basedOn: 3, text: "x" }]],
    [
      "2度使う",
      [
        { basedOn: 1, text: "x" },
        { basedOn: 1, text: "y" },
      ],
    ],
    ["空の文", [{ basedOn: 0, text: " " }]],
  ])("%s は受け取らない", (_label, policies) => {
    expect(validatePolicyRevisionResponse({ reply: "", policies }, 2).ok).toBe(
      false
    )
  })
})

describe("requestPolicyRevision", () => {
  it("方針の文と頼みだけを送り、案の番号を id へ戻す（DB には書かない）", async () => {
    const first = await createAiGradingPolicy("誤字は1字まで正答", userId)
    const second = await createAiGradingPolicy("誤字が1字なら正答", userId)
    const { provider, requests } = createFakeProvider({
      respond: async () =>
        completedResponse({
          reply: "似た2つをまとめました",
          policies: [{ basedOn: 1, text: "誤字は1字までなら正答にする" }],
        }),
    })
    const proposal = await requestPolicyRevision({
      policies: await listAiGradingPolicies(userId),
      request: "似た方針をまとめて",
      history: [],
      settings: SETTINGS,
      resolveProvider: async () => provider,
      signal: new AbortController().signal,
    })
    expect(proposal).toEqual({
      reply: "似た2つをまとめました",
      policies: [{ policyId: first.id, text: "誤字は1字までなら正答にする" }],
    })
    const sentText = JSON.stringify(requests[0])
    expect(sentText).toContain("誤字が1字なら正答")
    expect(sentText).toContain("似た方針をまとめて")
    expect(sentText).not.toContain(first.id)
    expect(sentText).not.toContain(second.id)
    expect(
      requests[0].variableParts.every((part) => part.kind === "text")
    ).toBe(true)
    // 案を返すだけで、方針は変わらない
    expect(await listAiGradingPolicies(userId)).toHaveLength(2)
  })
})

describe("applyAiGradingPolicyRevision", () => {
  it("一覧のとおりに消す・直す・足す・並べ替える", async () => {
    const first = await createAiGradingPolicy("A", userId)
    const second = await createAiGradingPolicy("B", userId)
    await applyAiGradingPolicyRevision(
      {
        basePolicyIds: [first.id, second.id],
        policies: [
          { policyId: null, text: "C" },
          { policyId: second.id, text: "B2" },
        ],
      },
      userId
    )
    const policies = await listAiGradingPolicies(userId)
    expect(policies.map((policy) => policy.text)).toEqual(["C", "B2"])
    expect(policies[1].id).toBe(second.id)
  })

  it("頼んだ後に一覧が変わっていたら適用しない", async () => {
    const first = await createAiGradingPolicy("A", userId)
    await createAiGradingPolicy("後から足した", userId)
    await expect(
      applyAiGradingPolicyRevision(
        {
          basePolicyIds: [first.id],
          policies: [{ policyId: first.id, text: "A2" }],
        },
        userId
      )
    ).rejects.toThrow("AI への依頼後に採点の方針が変更されました")
    expect(
      (await listAiGradingPolicies(userId)).map((policy) => policy.text)
    ).toEqual(["A", "後から足した"])
  })
})
