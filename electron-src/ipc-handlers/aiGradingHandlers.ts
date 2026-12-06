/**
 * AI採点（VLM 採点）の IPC（docs/vlm-grading-design.md）。
 *
 * 回（モーダルで始めた1回）・採点の方針・資料の画像・確認への答え・反映の口。事業者の同意とキーの口
 * （`aiProvider:*`）は別のファイルにある。**API キーを返すチャンネルはここにも作らない**（キーは
 * `aiGradingMainServices.ts` の中で復号され、事業者のクライアントへ渡るだけ）。
 *
 * 操作者は認証ストアから決める（renderer から利用者 id を受け取らない）。回は始めた教員のもので、
 * 確認への答えも反映もその教員だけができる。反映は、その教員自身の採点として書く。
 */

import type { PolicyRevisionTurn } from "@/lib/shared/aiGrading/policyRevision"

import { getAiGradingServices } from "../lib/aiGrading/aiGradingMainServices"
import {
  importAiMaterialImage,
  type ImportAiMaterialImageInput,
  removeUnreferencedMaterialImages,
} from "../lib/aiGrading/materialImageImport"
import { requestPolicyRevision } from "../lib/aiGrading/policyRevisionRequest"
import { getProviderCredentialStore } from "../lib/aiGrading/providerCredentialStore"
import type { StartAiGradingInput } from "../lib/aiGrading/questionGradingRunner"
import { getSharedFilesDirectory } from "../lib/dataManager"
import {
  applyAiGradingMemoryUpdate,
  dismissAiGradingMemoryUpdate,
} from "../lib/prisma/aiGradingMemory"
import {
  type AiQuestioningScoreWrite,
  writeAiQuestioningScores,
} from "../lib/prisma/aiGradingScoreWrite"
import {
  applyAiGradingPolicyRevision,
  completeAiGradingProposals,
  createAiGradingPolicy,
  deleteAiGradingPolicy,
  deleteAiGradingSession,
  dismissAiGradingMethodSuggestion,
  getOwnAiGradingQuestion,
  listAiGradingPolicies,
  listAiGradingSessions,
  listAiGradingUsage,
  markAiGradingQuestionAdopted,
  updateAiGradingPolicy,
} from "../lib/prisma/aiGradingSession"
import { getCurrentActorUserId } from "../lib/prisma/auditActor"
import { type HandlerMap } from "./ipcHandlerUtils"

/** 方針の書き直しを待つ長さ（方針の文だけなので、数分あれば返る） */
const POLICY_REVISION_TIMEOUT_MS = 5 * 60 * 1000

/** 操作者（ログイン中の教員）。ログインしていなければ投げる */
function requireActorUserId(): string {
  const actorUserId = getCurrentActorUserId()
  if (!actorUserId) throw new Error("ログインしていません")
  return actorUserId
}

/** AI採点の IPC チャンネル */
export const aiGradingHandlers = {
  // ── 回 ─────────────────────────────────────────────────────
  /** その試験で自分が始めた AI採点の回（設問・判定・確認の木。新しい順） */
  "aiGrading:listSessions": async (examId: string) =>
    listAiGradingSessions(examId, requireActorUserId()),

  /** すべての試験の、自分の AI採点の依頼と使用量（使用トークンの集計に使う） */
  "aiGrading:listMyUsage": async () => listAiGradingUsage(requireActorUserId()),

  /**
   * AI採点を始める（外部へ送る）。回と設問の行を作って返し、送るのは裏で続く
   * （進み具合は `aiGrading:progress` で届く）
   */
  "aiGrading:start": async (input: StartAiGradingInput) =>
    getAiGradingServices().runner.start(input, requireActorUserId()),

  /** 回を止める（その場の採点は中止し、バッチは事業者へ取り消しを頼む） */
  "aiGrading:cancel": async (sessionId: string) => {
    requireActorUserId()
    const services = getAiGradingServices()
    services.runner.cancel(sessionId)
    await services.batchCollector.cancelSession(sessionId)
  },

  /** 自分の回を消す（資料の画像も、どの回からも指されなければ消す） */
  "aiGrading:deleteSession": async (sessionId: string) => {
    const imagePaths = await deleteAiGradingSession(
      sessionId,
      requireActorUserId()
    )
    await removeUnreferencedMaterialImages(
      imagePaths,
      getSharedFilesDirectory()
    )
  },

  // ── 資料の画像（外部へは送らない） ───────────────────────────
  /** 資料の画像を試験フォルダへ取り込み、相対パスを返す（行は AI採点を始めるときに作る） */
  "aiGrading:importMaterialImage": async (
    input: ImportAiMaterialImageInput
  ) => {
    requireActorUserId()
    return importAiMaterialImage(input, getSharedFilesDirectory())
  },

  /** 取り込んだが使わなかった資料の画像を消す（どの回からも指されていないものだけ） */
  "aiGrading:discardMaterialImages": async (imagePaths: string[]) => {
    requireActorUserId()
    await removeUnreferencedMaterialImages(
      imagePaths,
      getSharedFilesDirectory()
    )
  },

  // ── 採点の方針（教員ごと） ───────────────────────────────────
  "aiGrading:listPolicies": async () =>
    listAiGradingPolicies(requireActorUserId()),
  "aiGrading:createPolicy": async (text: string) =>
    createAiGradingPolicy(text, requireActorUserId()),
  "aiGrading:updatePolicy": async (input: { policyId: string; text: string }) =>
    updateAiGradingPolicy(input, requireActorUserId()),
  "aiGrading:deletePolicy": async (policyId: string) =>
    deleteAiGradingPolicy(policyId, requireActorUserId()),
  /** 採点の方針の変更を AI に依頼する（案を返すだけで、DB には書かない） */
  "aiGrading:requestPolicyRevision": async (input: {
    request: string
    history: PolicyRevisionTurn[]
  }) =>
    requestPolicyRevision({
      policies: await listAiGradingPolicies(requireActorUserId()),
      request: input.request,
      history: input.history,
      settings: getProviderCredentialStore().getSettings(),
      resolveProvider: getAiGradingServices().dependencies.resolveProvider,
      signal: AbortSignal.timeout(POLICY_REVISION_TIMEOUT_MS),
    }),
  /** AI の案（または先生が直した一覧）を方針の一覧へまとめて適用する */
  "aiGrading:applyPolicyRevision": async (input: {
    basePolicyIds: string[]
    policies: { policyId: string | null; text: string }[]
  }) => applyAiGradingPolicyRevision(input, requireActorUserId()),

  // ── 確認と反映 ───────────────────────────────────────────────
  // 答えがそろう・発言すると、会話の次の回を AI へ送る（外部へ送る）
  /** 確認に選択肢で答える */
  "aiGrading:chooseOption": async (input: {
    confirmationId: string
    optionId: string
  }) => getAiGradingServices().runner.choose(input, requireActorUserId()),

  /** 確認に「その他」で答える */
  "aiGrading:answerOther": async (input: {
    confirmationId: string
    otherText: string
  }) => getAiGradingServices().runner.answerOther(input, requireActorUserId()),

  /** 確認を「AI に任せる」 */
  "aiGrading:delegateConfirmation": async (confirmationId: string) =>
    getAiGradingServices().runner.delegate(
      confirmationId,
      requireActorUserId()
    ),

  /** 確認に「この論点はこだわる」と答える */
  "aiGrading:insistConfirmation": async (confirmationId: string) =>
    getAiGradingServices().runner.insist(confirmationId, requireActorUserId()),

  /** 入力欄に書いた発言を送る（設問を名指さなければ回の全設問） */
  "aiGrading:sendMessage": async (input: {
    sessionId: string
    questionId: string | null
    text: string
  }) => getAiGradingServices().runner.sendMessage(input, requireActorUserId()),

  /** チャットの発言をメモリに追加する（AI が今のメモリと突き合わせて反映する。設定にかかわらず反映する） */
  "aiGrading:addToMemory": async (input: {
    sessionId: string
    text: string
    questionId: string | null
  }) => getAiGradingServices().runner.addToMemory(input, requireActorUserId()),
  /** AI が提案したメモリの見直しを反映する */
  "aiGrading:applyMemoryUpdate": async (updateId: string) =>
    applyAiGradingMemoryUpdate(updateId, requireActorUserId()),
  /** AI が提案したメモリの見直しを断る */
  "aiGrading:dismissMemoryUpdate": async (updateId: string) =>
    dismissAiGradingMemoryUpdate(updateId, requireActorUserId()),

  /** 失敗した回を送り直す */
  "aiGrading:retryQuestion": async (questionId: string) =>
    getAiGradingServices().runner.retry(questionId, requireActorUserId()),

  /** 「残りは任せる」 */
  "aiGrading:delegateRest": async (sessionId: string) =>
    getAiGradingServices().runner.delegateRest(sessionId, requireActorUserId()),

  /** 採点方式の変更の提案を閉じる */
  "aiGrading:dismissMethodSuggestion": async (questionId: string) =>
    dismissAiGradingMethodSuggestion(questionId, requireActorUserId()),

  /**
   * AI提案を自分の採点に反映する。書く点（確認で選んだ扱いを当てた判定）は画面が決めて渡す
   */
  /** 確認を終えて AI提案を完了する（「AI提案を画面で見る」） */
  "aiGrading:completeProposals": async (questionIds: string[]) =>
    completeAiGradingProposals(questionIds, requireActorUserId()),

  "aiGrading:adopt": async (input: {
    questionId: string
    scores: AiQuestioningScoreWrite[]
  }) => {
    const actorUserId = requireActorUserId()
    const question = await getOwnAiGradingQuestion(
      input.questionId,
      actorUserId
    )
    // 確認のある設問は、先生が確認を終えて AI提案を完了してから反映する
    if (question.confirmations.length > 0 && !question.proposalCompletedAt) {
      throw new Error("確認を終えてから反映してください")
    }
    await writeAiQuestioningScores(
      { cropRegionId: question.cropRegionId, scores: input.scores },
      actorUserId
    )
    await markAiGradingQuestionAdopted(input.questionId, actorUserId)
  },
} satisfies HandlerMap
