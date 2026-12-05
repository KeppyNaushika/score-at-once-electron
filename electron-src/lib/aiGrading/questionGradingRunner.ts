/**
 * AI採点の実行（docs/vlm-grading-design.md）。
 *
 * - 回で選んだ設問ごとに、答案を番号付きの一覧画像にして一度に送り、全員分の判定と先生への確認を返させる。
 *   AI に渡すのは番号（依頼ごとにばらばらに振る）と答案の画像だけで、受験者の id・生徒番号・氏名は送らない
 * - 送る答案は、既定ではその先生がまだ採点していない答案（採点済みも含めることを選べる）
 * - 一覧画像が多すぎる設問は、何回かの依頼に分ける（どの依頼にも同じ指示・模範解答・資料を付ける）
 * - その場の採点（realtime）: 設問を同時実行数を絞って送り、結果が届くたびに書いて画面へ知らせる。
 *   回ごとに AbortController を持ち、中止できる
 * - バッチ（batch）: 依頼をまとめて事業者へ預け、回収は `aiGradingBatchCollector.ts` が行う
 * - 確認の「その他」: 先生の答えに従って、確認に出した答案だけを判断し直させる（いつもその場で送る）
 *
 * 認証・権限の失敗はどの依頼でも同じ結果になるので、回の残りを止める。
 */

import * as crypto from "crypto"
import * as fsPromises from "fs/promises"

import {
  buildAnswerRangeText,
  buildQuestionGradingSchema,
  buildQuestionGradingText,
  buildRejudgeText,
  countStreamedJudgments,
  isPartialScoreStep,
  QUESTION_GRADING_SYSTEM_TEXT,
  validateQuestionGradingResponse,
} from "@/lib/shared/aiGrading/questionGrading"
import type { ScaleLevelForPrompt } from "@/lib/shared/aiGrading/scaleLevelsText"
import {
  type AiGradingStreamProgress,
  isAiGradingRunMode,
} from "@/types/aiGrading.types"
import { countedStatusOf, toScoringMethod } from "@/types/rubric.types"
import { toScoringStatus } from "@/types/scoringStatus.types"

import { readImageHeader } from "../imageOps"
import {
  answerAiGradingConfirmationOther,
  createAiGradingRequest,
  createAiGradingSession,
  getAiGradingRequestForProcessing,
  saveAiGradingResult,
  setAiGradingQuestionStatus,
  updateAiGradingRequest,
} from "../prisma/aiGradingSession"
import prisma from "../prisma/client"
import {
  type AnswerSheet,
  buildAnswerSheets,
  cropModelAnswer,
} from "./answerSheetImages"
import { toImagePart, toJsonSchemaObject } from "./gradingRequestFactory"
import type { AiGradingJobDependencies } from "./jobDependencies"
import { GradingProviderError } from "./providers/providerShared"
import type {
  GradingEffort,
  GradingProviderId,
  GradingRequest,
  PromptPart,
  ProviderGradingResponse,
  ProviderStreamSnapshot,
} from "./providers/types"
import { isGradingEffort, isGradingProviderId } from "./providers/types"

/** 1回の依頼の出力の上限（全員分の判定と配点理由を返すので大きく取る。思考も含む） */
const QUESTION_GRADING_MAX_OUTPUT_TOKENS = 32000

/**
 * 1回の依頼に載せる一覧画像の上限。事業者が1回に受け付ける画像の数より少なくし、
 * 模範解答と資料の分を残す（試行から得た初期値。要測定）
 */
const MAX_SHEETS_PER_REQUEST = 60

/** 出力の形の名前（OpenAI の json_schema の name） */
const OUTPUT_SCHEMA_NAME = "question_grading"

/** AI採点を始めるときに渡すもの */
export interface StartAiGradingInput {
  examId: string
  /** 選んだ設問（並び順） */
  cropRegionIds: string[]
  /** 設問ごとの部分点の刻み（採点領域 id → 点。無ければ 1） */
  partialScoreSteps: Record<string, number>
  /** 添付した資料の画像（取り込み済みの相対パス、並び順） */
  materialImagePaths: string[]
  /** 採点で気をつけてほしいこと */
  notes: string
  /** 送る採点の方針（1行に1つ） */
  policyText: string
  /** 自分が採点済みの答案も送るか */
  includeScored: boolean
  /** 採点方式の変更を AI が提案してよいか（設定の「採点方式の変更を AI が提案してよい」） */
  allowMethodSuggestion: boolean
  provider: GradingProviderId
  model: string
  effort: GradingEffort
  mode: "realtime" | "batch"
}

function assertValidStartInput(input: StartAiGradingInput): void {
  if (input.cropRegionIds.length === 0) {
    throw new Error("AI採点する設問を選んでください")
  }
  if (new Set(input.cropRegionIds).size !== input.cropRegionIds.length) {
    throw new Error("同じ設問が2回選ばれています")
  }
  if (
    Object.values(input.partialScoreSteps).some(
      (step) => !isPartialScoreStep(step)
    )
  ) {
    throw new Error("部分点の刻みの値が正しくありません")
  }
  if (!isGradingProviderId(input.provider)) {
    throw new Error(`対応していない事業者です: ${String(input.provider)}`)
  }
  if (input.model.trim() === "") throw new Error("モデルを指定してください")
  if (!isGradingEffort(input.effort)) {
    throw new Error(`effort の値が正しくありません: ${String(input.effort)}`)
  }
  if (!isAiGradingRunMode(input.mode)) {
    throw new Error(`送り方の値が正しくありません: ${String(input.mode)}`)
  }
}

/** 設問を送るのに要る行（設問・ページ・類型） */
async function loadQuestionSource(cropRegionId: string) {
  const cropRegion = await prisma.cropRegion.findUnique({
    where: { id: cropRegionId },
    include: {
      examPage: {
        include: {
          studentAnswerImages: { orderBy: [{ examStudentId: "asc" }] },
          // 氏名欄・生徒番号欄。広めの切り出しに写り込んだら塗りつぶして送る
          cropRegions: {
            where: { type: { in: ["STUDENT_NAME", "STUDENT_ID"] } },
          },
        },
      },
      scoreScale: { include: { levels: { orderBy: { sortOrder: "asc" } } } },
    },
  })
  if (!cropRegion) throw new Error("設問が見つかりません")
  return cropRegion
}

type QuestionSource = Awaited<ReturnType<typeof loadQuestionSource>>

const scaleLevelsOf = (source: QuestionSource): ScaleLevelForPrompt[] =>
  source.scoringMethod === "scale"
    ? (source.scoreScale?.levels ?? []).map((scaleLevel) => ({
        id: scaleLevel.id,
        label: scaleLevel.label,
        description: scaleLevel.description,
      }))
    : []

/** 画像のファイルを、送る画像の片にする（PNG か JPEG） */
async function readImagePart(absolutePath: string): Promise<PromptPart> {
  const header = await readImageHeader(absolutePath)
  return toImagePart(
    await fsPromises.readFile(absolutePath),
    header.format === "jpeg" ? "image/jpeg" : "image/png"
  )
}

/** 固定の部分（指示・模範解答・資料）。同じ設問の依頼には同じものを付ける */
async function buildFixedParts(input: {
  source: QuestionSource
  notes: string
  policyText: string
  allowMethodSuggestion: boolean
  partialScoreStep: number
  materialImagePaths: readonly string[]
  dependencies: AiGradingJobDependencies
}): Promise<PromptPart[]> {
  const { source, dependencies } = input
  const modelAnswerPath = source.examPage.imagePath
    ? dependencies.resolveDataPath(source.examPage.imagePath)
    : null
  const parts: PromptPart[] = [
    {
      kind: "text",
      text: buildQuestionGradingText({
        questionLabel: source.label,
        scoringMethod: toScoringMethod(source.scoringMethod),
        points: source.points,
        scaleLevels: scaleLevelsOf(source),
        hasModelAnswerImage: modelAnswerPath !== null,
        materialCount: input.materialImagePaths.length,
        notes: input.notes,
        policyText: input.policyText,
        allowMethodSuggestion: input.allowMethodSuggestion,
        partialScoreStep: input.partialScoreStep,
      }),
    },
  ]
  if (modelAnswerPath) {
    parts.push(toImagePart(await cropModelAnswer(modelAnswerPath, source)))
  }
  for (const materialImagePath of input.materialImagePaths) {
    parts.push(
      await readImagePart(dependencies.resolveDataPath(materialImagePath))
    )
  }
  return parts
}

/** 事業者への依頼の形にする */
function toGradingRequest(input: {
  requestId: string
  session: { model: string; effort: string }
  scoringMethod: string
  fixedParts: PromptPart[]
  variableParts: PromptPart[]
}): GradingRequest {
  return {
    customId: input.requestId,
    model: input.session.model,
    effort: isGradingEffort(input.session.effort)
      ? input.session.effort
      : "medium",
    maxOutputTokens: QUESTION_GRADING_MAX_OUTPUT_TOKENS,
    systemText: QUESTION_GRADING_SYSTEM_TEXT,
    fixedParts: input.fixedParts,
    variableParts: input.variableParts,
    // 同じ前置きで続けて送ることはほとんど無い（キャッシュへの書き込みは通常の入力より高い）
    cacheFixedParts: false,
    outputSchema: toJsonSchemaObject(
      buildQuestionGradingSchema(toScoringMethod(input.scoringMethod))
    ),
    outputSchemaName: OUTPUT_SCHEMA_NAME,
  }
}

/** 番号付きの答案を、一覧画像の束（依頼1回分ずつ）にする */
async function buildSheetChunks(
  answers: readonly { answerNumber: number; imagePath: string }[],
  source: QuestionSource
): Promise<AnswerSheet[][]> {
  const sheets = await buildAnswerSheets(
    answers,
    source,
    source.examPage.cropRegions
  )
  const chunks: AnswerSheet[][] = []
  for (let index = 0; index < sheets.length; index += MAX_SHEETS_PER_REQUEST) {
    chunks.push(sheets.slice(index, index + MAX_SHEETS_PER_REQUEST))
  }
  return chunks
}

/** 依頼の答案の画像（一覧画像と、番号の範囲の文） */
function variablePartsOf(
  chunk: readonly AnswerSheet[],
  extraText?: string
): PromptPart[] {
  const answerNumbers = chunk.flatMap((sheet) => sheet.answerNumbers)
  return [
    ...chunk.map((sheet) => toImagePart(sheet.png)),
    ...(extraText ? [{ kind: "text" as const, text: extraText }] : []),
    { kind: "text", text: buildAnswerRangeText(answerNumbers) },
  ]
}

/** 並びをばらばらにした写し（Fisher–Yates。暗号用の乱数で引く） */
function shuffled<T>(items: readonly T[]): T[] {
  const copy = [...items]
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapIndex = crypto.randomInt(index + 1)
    ;[copy[index], copy[swapIndex]] = [copy[swapIndex], copy[index]]
  }
  return copy
}

/** 送る準備のできた依頼 */
interface PreparedRequest {
  requestId: string
  sessionId: string
  questionId: string
  gradingRequest: GradingRequest
}

export function createQuestionGradingRunner(
  dependencies: AiGradingJobDependencies
) {
  /** 回ごとの中止の口（その場の採点だけ。判断し直しも同じ回に足す） */
  const abortControllers = new Map<string, Set<AbortController>>()

  const notify = (sessionId: string, questionId: string) =>
    dependencies.notifyProgress({ sessionId, questionId })

  /** 設問の状態を、依頼の進み具合から決め直す */
  async function settleQuestionStatus(questionId: string, sessionId: string) {
    const requests = await prisma.aiGradingRequest.findMany({
      where: { questionId },
    })
    const isRunning = requests.some(
      (request) =>
        request.status === "queued" || request.status === "in_progress"
    )
    if (isRunning) return
    const failed = requests.filter(
      (request) => request.status === "failed" || request.status === "canceled"
    )
    if (failed.length > 0) {
      await setAiGradingQuestionStatus(
        questionId,
        "failed",
        failed.map((request) => request.errorMessage).find(Boolean) ??
          "AI採点に失敗しました"
      )
    } else {
      await setAiGradingQuestionStatus(questionId, "judged")
    }
    notify(sessionId, questionId)
  }

  /** 依頼を失敗にする */
  async function failRequest(
    requestId: string,
    errorMessage: string,
    status: "failed" | "canceled" = "failed"
  ) {
    await updateAiGradingRequest(requestId, {
      status,
      errorMessage,
      endedAt: new Date(),
    })
  }

  /**
   * 事業者の応答を検証して書く。使えなければ依頼を失敗にする。
   * バッチの回収からも呼ぶ
   */
  async function applyResponse(
    requestId: string,
    response: ProviderGradingResponse
  ): Promise<void> {
    const request = await getAiGradingRequestForProcessing(requestId)
    if (!request) return
    const { question } = request
    const usage = response.usage
    if (response.stop !== "completed") {
      await updateAiGradingRequest(requestId, { ...usage })
      await failRequest(
        requestId,
        response.stop === "max_tokens"
          ? "AI の答えが長すぎて途中で切れました。答案を分けて送るか、モデルを変えてください"
          : response.errorMessage || "AI が答えませんでした"
      )
    } else {
      const answerNumbers = request.answers.map((answer) => answer.answerNumber)
      const scaleLevelIds =
        question.cropRegion.scoreScale?.levels.map(
          (scaleLevel) => scaleLevel.id
        ) ?? []
      const validation = validateQuestionGradingResponse(response.parsedJson, {
        scoringMethod: toScoringMethod(question.scoringMethod),
        points: question.points === null ? null : Number(question.points),
        scaleLevelIds,
        answerNumbers,
        acceptsConfirmations: request.kind === "judge",
        acceptsMethodSuggestion:
          request.kind === "judge" && question.session.allowMethodSuggestion,
        partialScoreStep: Number(question.partialScoreStep),
      })
      if (!validation.ok) {
        await updateAiGradingRequest(requestId, { ...usage })
        await failRequest(
          requestId,
          `AI の答えの形が合いませんでした: ${validation.reasons.slice(0, 5).join(" / ")}`
        )
      } else {
        await saveAiGradingResult({
          requestId,
          questionId: question.id,
          examStudentIdByNumber: new Map(
            request.answers.map((answer) => [
              answer.answerNumber,
              answer.examStudentId,
            ])
          ),
          judgments: validation.judgments,
          confirmations: validation.confirmations,
          methodSuggestion: validation.methodSuggestion,
          usage,
        })
      }
    }
    await settleQuestionStatus(question.id, question.sessionId)
  }

  /**
   * 届いている途中の返事を、様子が変わったときだけ画面へ知らせる（判定の数が増えた・考え始めた）。
   * DB には書かない
   */
  function streamNotifier(prepared: PreparedRequest) {
    let lastKey = ""
    return (snapshot: ProviderStreamSnapshot) => {
      const stream: AiGradingStreamProgress = {
        requestId: prepared.requestId,
        phase: snapshot.phase,
        judgedCount:
          snapshot.phase === "writing"
            ? countStreamedJudgments(snapshot.textSnapshot)
            : 0,
      }
      const key = `${stream.phase}:${stream.judgedCount}`
      if (key === lastKey) return
      lastKey = key
      dependencies.notifyProgress({
        sessionId: prepared.sessionId,
        questionId: prepared.questionId,
        stream,
      })
    }
  }

  /** その場で1件送る。認証・権限の失敗は投げて回の残りを止める */
  async function sendRealtime(
    prepared: PreparedRequest,
    providerId: GradingProviderId,
    signal: AbortSignal
  ) {
    await updateAiGradingRequest(prepared.requestId, { status: "in_progress" })
    try {
      const provider = await dependencies.resolveProvider(providerId)
      const response = await provider.grade(
        prepared.gradingRequest,
        signal,
        streamNotifier(prepared)
      )
      await applyResponse(prepared.requestId, response)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      const canceled =
        signal.aborted ||
        (error instanceof GradingProviderError && error.kind === "aborted")
      await failRequest(
        prepared.requestId,
        canceled ? "中止しました" : message,
        canceled ? "canceled" : "failed"
      )
      const request = await prisma.aiGradingRequest.findUnique({
        where: { id: prepared.requestId },
        include: { question: true },
      })
      if (request) {
        await settleQuestionStatus(
          request.questionId,
          request.question.sessionId
        )
      }
      if (
        error instanceof GradingProviderError &&
        (error.kind === "authentication" || error.kind === "permission")
      ) {
        throw error
      }
    }
  }

  /** 同時実行数を絞って順に送る */
  async function runRealtime(
    sessionId: string,
    providerId: GradingProviderId,
    preparedRequests: readonly PreparedRequest[]
  ) {
    const controller = new AbortController()
    const controllers = abortControllers.get(sessionId) ?? new Set()
    controllers.add(controller)
    abortControllers.set(sessionId, controllers)
    const queue = [...preparedRequests]
    const worker = async () => {
      while (queue.length > 0 && !controller.signal.aborted) {
        const next = queue.shift()
        if (!next) break
        try {
          await sendRealtime(next, providerId, controller.signal)
        } catch {
          // 認証・権限の失敗: 残りも同じ結果になるので止める
          controller.abort()
        }
      }
    }
    try {
      await Promise.all(
        Array.from(
          { length: Math.max(1, dependencies.getConcurrency()) },
          worker
        )
      )
    } finally {
      controllers.delete(controller)
      if (controllers.size === 0) abortControllers.delete(sessionId)
      // 送らずに残った依頼は中止にする
      for (const prepared of queue) {
        await failRequest(prepared.requestId, "中止しました", "canceled")
        const request = await prisma.aiGradingRequest.findUnique({
          where: { id: prepared.requestId },
          include: { question: true },
        })
        if (request) {
          await settleQuestionStatus(request.questionId, sessionId)
        }
      }
    }
  }

  /** 設問1つ分の判断の依頼を作る（送る答案が無ければ設問を失敗にして空を返す） */
  async function prepareJudgeRequests(input: {
    questionId: string
    session: {
      id: string
      userId: string
      model: string
      effort: string
      notes: string
      policyText: string
      allowMethodSuggestion: boolean
    }
    cropRegionId: string
    partialScoreStep: number
    materialImagePaths: readonly string[]
    includeScored: boolean
    clientId: string
  }): Promise<PreparedRequest[]> {
    const source = await loadQuestionSource(input.cropRegionId)
    const ownScores = await prisma.questionScore.findMany({
      where: { cropRegionId: input.cropRegionId, userId: input.session.userId },
    })
    const scoredExamStudentIds = new Set(
      ownScores
        .filter(
          (questionScore) =>
            countedStatusOf(
              source.scoringMethod,
              toScoringStatus(questionScore.status)
            ) !== "unscored"
        )
        .map((questionScore) => questionScore.examStudentId)
    )
    const answerImages = source.examPage.studentAnswerImages.filter(
      (answerImage) =>
        input.includeScored ||
        !scoredExamStudentIds.has(answerImage.examStudentId)
    )
    if (answerImages.length === 0) {
      await setAiGradingQuestionStatus(
        input.questionId,
        "failed",
        "AI採点する答案がありません（どの答案も自分で採点済みです）"
      )
      return []
    }
    // 番号は依頼ごとに答案をばらばらに並べ替えてから振る（番号から名簿の順や受験者を辿れないように）。
    // AI に渡すのは番号だけで、番号と受験者の対応は依頼の対応表（AiGradingRequestAnswer）にだけ持つ
    const numbered = shuffled(answerImages).map((answerImage, index) => ({
      answerNumber: index + 1,
      examStudentId: answerImage.examStudentId,
      imagePath: dependencies.resolveDataPath(answerImage.imagePath),
    }))
    const fixedParts = await buildFixedParts({
      source,
      notes: input.session.notes,
      policyText: input.session.policyText,
      allowMethodSuggestion: input.session.allowMethodSuggestion,
      partialScoreStep: input.partialScoreStep,
      materialImagePaths: input.materialImagePaths,
      dependencies,
    })
    const chunks = await buildSheetChunks(numbered, source)
    const prepared: PreparedRequest[] = []
    for (const chunk of chunks) {
      const numbersInChunk = new Set(
        chunk.flatMap((sheet) => sheet.answerNumbers)
      )
      const request = await createAiGradingRequest({
        questionId: input.questionId,
        kind: "judge",
        submittedClientId: input.clientId,
        answers: numbered
          .filter((answer) => numbersInChunk.has(answer.answerNumber))
          .map(({ examStudentId, answerNumber }) => ({
            examStudentId,
            answerNumber,
          })),
      })
      prepared.push({
        requestId: request.id,
        sessionId: input.session.id,
        questionId: input.questionId,
        gradingRequest: toGradingRequest({
          requestId: request.id,
          session: input.session,
          scoringMethod: source.scoringMethod,
          fixedParts,
          variableParts: variablePartsOf(chunk),
        }),
      })
    }
    await setAiGradingQuestionStatus(input.questionId, "judging")
    return prepared
  }

  /** バッチで預ける */
  async function submitBatch(
    providerId: GradingProviderId,
    preparedRequests: readonly PreparedRequest[]
  ) {
    const provider = await dependencies.resolveProvider(providerId)
    try {
      const { externalBatchId } = await provider.submitBatch(
        preparedRequests.map((prepared) => prepared.gradingRequest)
      )
      for (const prepared of preparedRequests) {
        await updateAiGradingRequest(prepared.requestId, {
          status: "in_progress",
          externalBatchId,
        })
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      for (const prepared of preparedRequests) {
        await failRequest(prepared.requestId, message)
        const request = await prisma.aiGradingRequest.findUnique({
          where: { id: prepared.requestId },
          include: { question: true },
        })
        if (request) {
          await settleQuestionStatus(
            request.questionId,
            request.question.sessionId
          )
        }
      }
    }
  }

  return {
    applyResponse,

    /** バッチから結果の返らなかった依頼を失敗にする */
    async failUnreturned(requestId: string) {
      await failRequest(
        requestId,
        "結果が返りませんでした（期限切れ・取り消し）。もう一度 AI採点してください"
      )
      const request = await prisma.aiGradingRequest.findUnique({
        where: { id: requestId },
        include: { question: true },
      })
      if (request) {
        await settleQuestionStatus(
          request.questionId,
          request.question.sessionId
        )
      }
    },

    /**
     * AI採点を始める。回と設問の行を作って返し、送るのは後ろで続ける
     * （その場の採点の結果は知らせで画面へ届く）
     */
    async start(input: StartAiGradingInput, actorUserId: string) {
      assertValidStartInput(input)
      if (input.mode === "batch") {
        const provider = await dependencies.resolveProvider(input.provider)
        if (!provider.capabilities.batch) {
          throw new Error("この事業者はバッチに対応していません")
        }
      } else {
        // 同意・キーが無ければここで止める（何も作らない）
        await dependencies.resolveProvider(input.provider)
      }
      const clientId = dependencies.getClientId()
      const sources = await Promise.all(
        input.cropRegionIds.map((cropRegionId) =>
          loadQuestionSource(cropRegionId)
        )
      )
      if (sources.some((source) => source.examPage.examId !== input.examId)) {
        throw new Error("ほかの試験の設問が含まれています")
      }
      const session = await createAiGradingSession(
        {
          examId: input.examId,
          provider: input.provider,
          model: input.model,
          effort: input.effort,
          mode: input.mode,
          notes: input.notes.trim(),
          policyText: input.policyText.trim(),
          allowMethodSuggestion: input.allowMethodSuggestion,
          materialImagePaths: input.materialImagePaths,
          questions: sources.map((source) => ({
            cropRegionId: source.id,
            points: source.points,
            scoringMethod: source.scoringMethod,
            partialScoreStep: input.partialScoreSteps[source.id] ?? 1,
          })),
        },
        actorUserId
      )

      void (async () => {
        const preparedRequests: PreparedRequest[] = []
        for (const question of session.questions) {
          try {
            preparedRequests.push(
              ...(await prepareJudgeRequests({
                questionId: question.id,
                session,
                cropRegionId: question.cropRegionId,
                partialScoreStep: Number(question.partialScoreStep),
                materialImagePaths: input.materialImagePaths,
                includeScored: input.includeScored,
                clientId,
              }))
            )
          } catch (error) {
            await setAiGradingQuestionStatus(
              question.id,
              "failed",
              error instanceof Error ? error.message : String(error)
            )
          }
          notify(session.id, question.id)
        }
        if (preparedRequests.length === 0) return
        if (input.mode === "batch") {
          await submitBatch(input.provider, preparedRequests)
        } else {
          await runRealtime(session.id, input.provider, preparedRequests)
        }
      })().catch((error: unknown) => {
        console.error("AI採点の実行に失敗しました", error)
      })
      return { sessionId: session.id }
    },

    /** 回のその場の採点を止める（送っている途中の依頼は中止にする） */
    cancel(sessionId: string) {
      abortControllers
        .get(sessionId)
        ?.forEach((controller) => controller.abort())
    },

    /**
     * 確認に「その他」で答え、確認に出した答案を先生の答えに従って判断し直させる（その場で送る）
     */
    async answerOther(
      input: { confirmationId: string; otherText: string },
      actorUserId: string
    ) {
      const confirmation = await answerAiGradingConfirmationOther(
        input,
        actorUserId
      )
      const { question } = confirmation
      const { session } = question
      if (!isGradingProviderId(session.provider)) {
        throw new Error("この回の事業者は使えません")
      }
      const providerId = session.provider
      await dependencies.resolveProvider(providerId)
      // 判断のときに付けた番号を使う（先生にも AI にも同じ番号で伝わる）
      const memberIds = confirmation.members.map(
        (member) => member.examStudentId
      )
      const previousAnswers = await prisma.aiGradingRequestAnswer.findMany({
        where: {
          examStudentId: { in: memberIds },
          request: { questionId: question.id, kind: "judge" },
        },
      })
      const numberOf = new Map(
        previousAnswers.map((answer) => [
          answer.examStudentId,
          answer.answerNumber,
        ])
      )
      const source = await loadQuestionSource(question.cropRegionId)
      const imagePathOf = new Map(
        source.examPage.studentAnswerImages.map((answerImage) => [
          answerImage.examStudentId,
          answerImage.imagePath,
        ])
      )
      const numbered = memberIds.flatMap((examStudentId) => {
        const answerNumber = numberOf.get(examStudentId)
        const imagePath = imagePathOf.get(examStudentId)
        return answerNumber === undefined || imagePath === undefined
          ? []
          : [
              {
                examStudentId,
                answerNumber,
                imagePath: dependencies.resolveDataPath(imagePath),
              },
            ]
      })
      if (numbered.length === 0) {
        throw new Error("確認に出した答案の画像が見つかりません")
      }
      numbered.sort((left, right) => left.answerNumber - right.answerNumber)
      const materials = await prisma.aiGradingMaterial.findMany({
        where: { sessionId: session.id },
        orderBy: { sortOrder: "asc" },
      })
      const fixedParts = await buildFixedParts({
        source,
        notes: session.notes,
        policyText: session.policyText,
        allowMethodSuggestion: false,
        partialScoreStep: Number(question.partialScoreStep),
        materialImagePaths: materials.map((material) => material.imagePath),
        dependencies,
      })
      const chunks = await buildSheetChunks(numbered, source)
      const request = await createAiGradingRequest({
        questionId: question.id,
        kind: "rejudge",
        submittedClientId: dependencies.getClientId(),
        answers: numbered.map(({ examStudentId, answerNumber }) => ({
          examStudentId,
          answerNumber,
        })),
      })
      await setAiGradingQuestionStatus(question.id, "rejudging")
      notify(session.id, question.id)
      const prepared: PreparedRequest = {
        requestId: request.id,
        sessionId: question.sessionId,
        questionId: question.id,
        gradingRequest: toGradingRequest({
          requestId: request.id,
          session,
          scoringMethod: question.scoringMethod,
          fixedParts,
          variableParts: variablePartsOf(
            chunks.flat(),
            buildRejudgeText({
              confirmationTitle: confirmation.title,
              questionText: confirmation.questionText,
              teacherInstruction: confirmation.otherText,
              answerNumbers: numbered.map((answer) => answer.answerNumber),
            })
          ),
        }),
      }
      void runRealtime(session.id, providerId, [prepared]).catch(
        (error: unknown) => {
          console.error("AI採点の判断し直しに失敗しました", error)
        }
      )
    },
  }
}
