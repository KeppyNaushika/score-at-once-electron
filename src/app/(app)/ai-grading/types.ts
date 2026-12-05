/**
 * 「AI採点」の画面の中で共有する型。
 *
 * main から届く行の形は、IPC の戻り値から推論で取る。手で書き写さない。
 */

import type { listAiGradingUsage } from "@/electron-src/lib/prisma/aiGradingSession"
import type { Serialized } from "@/types/prismaExtensions"

/** すべての試験の、自分の AI採点の依頼1件（設問・回・試験付き） */
type MyAiGradingRequestRow = Serialized<
  Awaited<ReturnType<typeof listAiGradingUsage>>
>[number]

/**
 * 使用量を集計する1行（依頼1件）。事業者・モデル・送り方は回の列から写す
 * （単価を引くのと、モデルごとに分けるのに使う）
 */
export interface AiUsageRow {
  provider: string
  model: string
  mode: string
  createdAt: Date
  inputTokens: number
  outputTokens: number
  cacheReadTokens: number
  cacheWriteTokens: number
  exam: MyAiGradingRequestRow["question"]["session"]["exam"]
}

/** 依頼の行を、集計する1行にする */
export function toAiUsageRow(request: MyAiGradingRequestRow): AiUsageRow {
  const { session } = request.question
  return {
    provider: session.provider,
    model: session.model,
    mode: session.mode,
    createdAt: request.createdAt,
    inputTokens: request.inputTokens,
    outputTokens: request.outputTokens,
    cacheReadTokens: request.cacheReadTokens,
    cacheWriteTokens: request.cacheWriteTokens,
    exam: session.exam,
  }
}
