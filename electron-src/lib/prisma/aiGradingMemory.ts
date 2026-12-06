/**
 * AI採点の会話からのメモリの見直し（docs/vlm-grading-design.md §3-4c）の読み書き。
 * メモリそのものは先生ごとの AiGradingPolicy。見直しは回（AiGradingSession）に属し、チャットに出す
 */

import type { MemoryChange } from "@/lib/shared/aiGrading/memoryUpdate"

import prisma from "./client"

/** 見直しを始める（running） */
export async function createAiGradingMemoryUpdate(input: {
  sessionId: string
  mode: "auto" | "ask"
  trigger: "ai" | "teacher"
  sourceText: string
}) {
  return prisma.aiGradingMemoryUpdate.create({ data: input })
}

/** 見直しの元にする、回と先生のメモリ・同じ回で断った案 */
export async function loadMemoryUpdateContext(sessionId: string) {
  const session = await prisma.aiGradingSession.findUniqueOrThrow({
    where: { id: sessionId },
    include: {
      exam: true,
      memoryUpdates: {
        where: { status: "dismissed" },
        orderBy: { createdAt: "asc" },
        include: { changes: { orderBy: { sortOrder: "asc" } } },
      },
    },
  })
  const policies = await prisma.aiGradingPolicy.findMany({
    where: { userId: session.userId },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  })
  return { session, policies }
}

/** 見直しが失敗した */
export async function failAiGradingMemoryUpdate(
  updateId: string,
  errorMessage: string,
  usage?: {
    inputTokens: number
    outputTokens: number
    cacheReadTokens: number
    cacheWriteTokens: number
  }
) {
  await prisma.aiGradingMemoryUpdate.update({
    where: { id: updateId },
    data: { status: "failed", errorMessage, endedAt: new Date(), ...usage },
  })
}

/**
 * AI の返した変更を書く。変更が無ければ none、あれば proposed（反映は {@link applyAiGradingMemoryUpdate}）。
 * policies は頼んだときのメモリ（変更の番号はこの並びの添字）
 */
export async function saveAiGradingMemoryUpdateResult(input: {
  updateId: string
  replyText: string
  changes: MemoryChange[]
  policies: readonly { id: string; text: string }[]
  usage: {
    inputTokens: number
    outputTokens: number
    cacheReadTokens: number
    cacheWriteTokens: number
  }
}) {
  await prisma.aiGradingMemoryUpdate.update({
    where: { id: input.updateId },
    data: {
      status: input.changes.length === 0 ? "none" : "proposed",
      replyText: input.replyText,
      endedAt: new Date(),
      ...input.usage,
      changes: {
        create: input.changes.map((change, index) => {
          const policy =
            change.policyIndex === null
              ? null
              : input.policies[change.policyIndex]
          return {
            policyId: policy?.id ?? null,
            beforeText: policy?.text ?? "",
            afterText: change.text,
            sortOrder: index,
          }
        }),
      },
    },
  })
}

/**
 * 提案した見直しをメモリへ反映する（追加は並びの最後に足し、作ったメモリを変更に結ぶ）。
 * 書き換え・削除の相手が先生の手で既に消えていれば、その変更は飛ばす
 */
export async function applyAiGradingMemoryUpdate(
  updateId: string,
  userId: string
) {
  await prisma.$transaction(async (tx) => {
    const update = await tx.aiGradingMemoryUpdate.findFirstOrThrow({
      where: { id: updateId, status: "proposed", session: { userId } },
      include: { changes: { orderBy: { sortOrder: "asc" } } },
    })
    const last = await tx.aiGradingPolicy.findFirst({
      where: { userId },
      orderBy: { sortOrder: "desc" },
    })
    let nextSortOrder = (last?.sortOrder ?? -1) + 1
    for (const change of update.changes) {
      if (change.beforeText === "") {
        const created = await tx.aiGradingPolicy.create({
          data: { userId, text: change.afterText, sortOrder: nextSortOrder },
        })
        nextSortOrder += 1
        await tx.aiGradingMemoryChange.update({
          where: { id: change.id },
          data: { policyId: created.id },
        })
      } else if (change.policyId !== null && change.afterText === "") {
        await tx.aiGradingPolicy.deleteMany({
          where: { id: change.policyId, userId },
        })
      } else if (change.policyId !== null) {
        await tx.aiGradingPolicy.updateMany({
          where: { id: change.policyId, userId },
          data: { text: change.afterText },
        })
      }
    }
    await tx.aiGradingMemoryUpdate.update({
      where: { id: updateId },
      data: { status: "applied" },
    })
  })
}

/** 提案した見直しを断る（同じ回では、同じ内容をもう提案しない） */
export async function dismissAiGradingMemoryUpdate(
  updateId: string,
  userId: string
) {
  const updated = await prisma.aiGradingMemoryUpdate.updateMany({
    where: { id: updateId, status: "proposed", session: { userId } },
    data: { status: "dismissed" },
  })
  if (updated.count === 0) throw new Error("メモリの提案が見つかりません")
}
