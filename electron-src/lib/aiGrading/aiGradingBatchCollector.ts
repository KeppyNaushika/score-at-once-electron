/**
 * この端末が事業者へ預けた AI採点のバッチを回収する（docs/vlm-grading-design.md）。
 *
 * 預けた依頼（status が in_progress で externalBatchId を持つもの）をバッチごとにまとめ、
 * バッチが終わっていれば結果を読んで依頼へ書く（検証と書き込みは実行の口 `applyResponse` と同じ）。
 * 結果の返らなかった依頼は失敗にする。取り込んだら事業者側の預け物を消す。
 */

import { listAiGradingRequestsToCollect } from "../prisma/aiGradingSession"
import prisma from "../prisma/client"
import type { AiGradingJobDependencies } from "./jobDependencies"
import { isGradingProviderId } from "./providers/types"
import type { createQuestionGradingRunner } from "./questionGradingRunner"

/** 回収を確かめる間隔 */
const DEFAULT_POLL_INTERVAL_MS = 60_000

export function createAiGradingBatchCollector(
  dependencies: AiGradingJobDependencies,
  runner: ReturnType<typeof createQuestionGradingRunner>
) {
  let isPolling = false

  /** バッチ1つを確かめて、終わっていれば取り込む */
  async function collectBatch(
    externalBatchId: string,
    providerId: string,
    requestIds: readonly string[]
  ) {
    if (!isGradingProviderId(providerId)) return
    const provider = await dependencies.resolveProvider(providerId)
    const batchStatus = await provider.getBatchStatus(externalBatchId)
    if (batchStatus === "in_progress" || batchStatus === "canceling") return

    const pending = new Set(requestIds)
    if (batchStatus === "ended") {
      for await (const batchResult of provider.readBatchResults(
        externalBatchId
      )) {
        if (!pending.has(batchResult.customId)) continue
        pending.delete(batchResult.customId)
        await runner.applyResponse(batchResult.customId, batchResult.response)
      }
    }
    for (const requestId of pending) {
      await runner.failUnreturned(requestId)
    }
    try {
      await provider.cleanupBatch?.(externalBatchId)
    } catch (error) {
      console.warn(
        `[aiGrading] 事業者側のバッチの預け物を消せませんでした: ${externalBatchId}`,
        error
      )
    }
  }

  /** この端末が預けて、まだ取り込んでいないバッチを1回ずつ確かめる */
  async function pollOnce(): Promise<void> {
    if (isPolling) return
    isPolling = true
    try {
      const requests = await listAiGradingRequestsToCollect(
        dependencies.getClientId()
      )
      const batches = new Map<
        string,
        { providerId: string; requestIds: string[] }
      >()
      for (const request of requests) {
        if (!request.externalBatchId) continue
        const batch = batches.get(request.externalBatchId) ?? {
          providerId: request.question.session.provider,
          requestIds: [],
        }
        batch.requestIds.push(request.id)
        batches.set(request.externalBatchId, batch)
      }
      for (const [externalBatchId, batch] of batches) {
        try {
          await collectBatch(
            externalBatchId,
            batch.providerId,
            batch.requestIds
          )
        } catch (error) {
          console.warn(
            `[aiGrading] バッチの回収に失敗しました: ${externalBatchId}`,
            error
          )
        }
      }
    } finally {
      isPolling = false
    }
  }

  /** 回のバッチを取り消す（事業者へ頼むだけ。取り消された結果は回収で失敗になる） */
  async function cancelSession(sessionId: string) {
    const requests = await prisma.aiGradingRequest.findMany({
      where: {
        status: "in_progress",
        externalBatchId: { not: null },
        question: { sessionId },
      },
      include: { question: { include: { session: true } } },
    })
    const batchIds = new Set(
      requests.flatMap((request) =>
        request.externalBatchId ? [request.externalBatchId] : []
      )
    )
    const providerId = requests[0]?.question.session.provider
    if (!providerId || !isGradingProviderId(providerId)) return
    const provider = await dependencies.resolveProvider(providerId)
    for (const batchId of batchIds) await provider.cancelBatch(batchId)
  }

  return { pollOnce, cancelSession }
}

/**
 * 起動時と一定間隔で回収する。止めるには戻り値を呼ぶ。
 *
 * @param shouldPoll 回収してよいか（同意もキーも無い端末では何もしない）
 */
export function startAiGradingBatchPolling(
  collector: ReturnType<typeof createAiGradingBatchCollector>,
  shouldPoll: () => boolean,
  intervalMs: number = DEFAULT_POLL_INTERVAL_MS
): () => void {
  const tick = () => {
    if (!shouldPoll()) return
    collector.pollOnce().catch((error: unknown) => {
      console.warn("[aiGrading] バッチの回収を確かめられませんでした:", error)
    })
  }
  tick()
  const timer = setInterval(tick, intervalMs)
  return () => clearInterval(timer)
}
