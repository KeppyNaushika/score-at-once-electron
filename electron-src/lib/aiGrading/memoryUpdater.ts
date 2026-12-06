/**
 * AI採点の会話から、先生の採点の基準をメモリへ反映する（docs/vlm-grading-design.md §3-4c）。Electron に依存しない。
 *
 * - 採点の AI が返事の memoryNote に決まりを書いたとき（いつ書くかは AI が決める）、設定が「提案しない」でなければ見直す。
 *   「自動で追加して知らせる」ならそのまま反映し、「追加するか聞く」なら提案として残す
 * - 先生がチャットの発言から「メモリに追加」を選んだときは、設定にかかわらず見直して反映する
 * - 送るのはメモリの文・挙がった文・試験と設問の名前・先生が断った案だけ（答案の画像・生徒の情報は送らない）。
 *   送信先・モデル・Effort は回と同じ
 */

import {
  buildMemoryUpdateText,
  MEMORY_UPDATE_SCHEMA,
  MEMORY_UPDATE_SYSTEM_TEXT,
  validateMemoryUpdateResponse,
} from "@/lib/shared/aiGrading/memoryUpdate"

import {
  applyAiGradingMemoryUpdate,
  createAiGradingMemoryUpdate,
  failAiGradingMemoryUpdate,
  loadMemoryUpdateContext,
  saveAiGradingMemoryUpdateResult,
} from "../prisma/aiGradingMemory"
import { toJsonSchemaObject } from "./gradingRequestFactory"
import type { AiGradingJobDependencies } from "./jobDependencies"
import { isGradingEffort, isGradingProviderId } from "./providers/types"

const MEMORY_UPDATE_MAX_OUTPUT_TOKENS = 4000

export function createMemoryUpdater(dependencies: AiGradingJobDependencies) {
  /** 見直しを1回走らせる。失敗は記録してチャットに出す（投げない） */
  async function run(input: {
    sessionId: string
    questionLabels: string[]
    trigger: "ai" | "teacher"
    mode: "auto" | "ask"
    sourceText: string
  }) {
    const { session, policies } = await loadMemoryUpdateContext(input.sessionId)
    const update = await createAiGradingMemoryUpdate({
      sessionId: input.sessionId,
      mode: input.mode,
      trigger: input.trigger,
      sourceText: input.sourceText,
    })
    const notify = () =>
      dependencies.notifyProgress({
        sessionId: input.sessionId,
        questionId: null,
      })
    notify()
    try {
      if (!isGradingProviderId(session.provider)) {
        throw new Error("送信先が分かりません")
      }
      const provider = await dependencies.resolveProvider(session.provider)
      const response = await provider.grade(
        {
          customId: update.id,
          model: session.model,
          effort: isGradingEffort(session.effort) ? session.effort : "medium",
          maxOutputTokens: MEMORY_UPDATE_MAX_OUTPUT_TOKENS,
          systemText: MEMORY_UPDATE_SYSTEM_TEXT,
          fixedParts: [],
          variableParts: [
            {
              kind: "text",
              text: buildMemoryUpdateText({
                memoryTexts: policies.map((policy) => policy.text),
                sourceText: input.sourceText,
                trigger: input.trigger,
                examName: session.exam.examName,
                questionLabels: input.questionLabels,
                dismissedTexts: session.memoryUpdates.flatMap((dismissed) =>
                  dismissed.changes.flatMap((change) =>
                    change.afterText === "" ? [] : [change.afterText]
                  )
                ),
              }),
            },
          ],
          cacheFixedParts: false,
          outputSchema: toJsonSchemaObject(MEMORY_UPDATE_SCHEMA),
          outputSchemaName: "memory_update",
        },
        new AbortController().signal
      )
      if (response.stop !== "completed") {
        await failAiGradingMemoryUpdate(
          update.id,
          response.errorMessage || "AI から返事を受け取れませんでした",
          response.usage
        )
        return
      }
      const validation = validateMemoryUpdateResponse(
        response.parsedJson,
        policies.length
      )
      if (!validation.ok) {
        await failAiGradingMemoryUpdate(
          update.id,
          validation.reason,
          response.usage
        )
        return
      }
      await saveAiGradingMemoryUpdateResult({
        updateId: update.id,
        replyText: validation.reply,
        changes: validation.changes,
        policies,
        usage: response.usage,
      })
      if (input.mode === "auto" && validation.changes.length > 0) {
        await applyAiGradingMemoryUpdate(update.id, session.userId)
      }
    } catch (error) {
      await failAiGradingMemoryUpdate(
        update.id,
        error instanceof Error ? error.message : "メモリを見直せませんでした"
      )
    } finally {
      notify()
    }
  }

  return {
    /** 採点の AI が memoryNote を書いた（設定が「提案しない」なら何もしない） */
    async fromGrading(input: {
      sessionId: string
      questionLabel: string
      memoryNote: string
    }) {
      const mode = dependencies.getMemoryUpdateMode()
      if (mode === "off" || input.memoryNote === "") return
      await run({
        sessionId: input.sessionId,
        questionLabels: [input.questionLabel],
        trigger: "ai",
        mode,
        sourceText: input.memoryNote,
      })
    },
    /** 先生がチャットの発言から「メモリに追加」を選んだ（設定にかかわらず反映する） */
    async fromTeacher(input: {
      sessionId: string
      questionLabels: string[]
      text: string
    }) {
      const text = input.text.trim()
      if (text === "") throw new Error("メモリに追加する文がありません")
      await run({
        sessionId: input.sessionId,
        questionLabels: input.questionLabels,
        trigger: "teacher",
        mode: "auto",
        sourceText: text,
      })
    },
  }
}
