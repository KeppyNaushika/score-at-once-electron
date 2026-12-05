import { queryOptions } from "@tanstack/react-query"

import { defineMutation } from "./defineMutation"
import { scopeKeys } from "./keys"
import { questionScoresScope } from "./scoring"

/**
 * AI採点（VLM 採点）の回・採点の方針・資料の画像・確認・反映（docs/vlm-grading-design.md）。
 *
 * 回は試験ごと・先生ごとに1本のキーへ載せる（タブは試験で1つ）。どの書き込みもその試験の回の
 * 一覧を古くする。採点の方針は先生ごとで試験をまたぐので、試験のまとまりの外に置く。
 *
 * 対応する preload は `electron-src/preload-apis/aiGradingApi.ts`。
 */

// =====================================================================
// 取得
// =====================================================================

/** その試験で自分が始めた AI採点の回（設問・判定・確認の木。新しい順） */
export const aiGradingSessionsQuery = (examId: string) =>
  queryOptions({
    queryKey: [...scopeKeys.exam(examId), "aiGradingSessions"] as const,
    queryFn: () => window.electronAPI.aiGrading.listSessions(examId),
  })

/** すべての試験の、自分の AI採点の依頼（「AI採点」の画面の使用トークンに使う） */
export const myAiGradingUsageQuery = () =>
  queryOptions({
    queryKey: ["myAiGradingUsage"] as const,
    queryFn: () => window.electronAPI.aiGrading.listMyUsage(),
  })

/** 自分の採点の方針（並び順） */
export const aiGradingPoliciesQuery = () =>
  queryOptions({
    queryKey: ["aiGradingPolicies"] as const,
    queryFn: () => window.electronAPI.aiGrading.listPolicies(),
  })

/** 回の行の形 */
export type AiGradingSessionRow = Awaited<
  ReturnType<typeof window.electronAPI.aiGrading.listSessions>
>[number]

// =====================================================================
// 書き込み
// =====================================================================

/** AI採点を始める（外部へ送る）。回が作られ、送るのは裏で続く */
export const startAiGradingMutation = (examId: string) =>
  defineMutation({
    mutationFn: (
      input: Parameters<typeof window.electronAPI.aiGrading.start>[0]
    ) => window.electronAPI.aiGrading.start(input),
    meta: {
      invalidates: [
        aiGradingSessionsQuery(examId).queryKey,
        myAiGradingUsageQuery().queryKey,
      ],
      errorMessage: "AI採点を始められませんでした",
    },
  })

/** 回を止める */
export const cancelAiGradingMutation = (examId: string) =>
  defineMutation({
    mutationFn: (sessionId: string) =>
      window.electronAPI.aiGrading.cancel(sessionId),
    meta: {
      invalidates: [
        aiGradingSessionsQuery(examId).queryKey,
        myAiGradingUsageQuery().queryKey,
      ],
      errorMessage: "AI採点を止められませんでした",
    },
  })

/** 自分の回を消す */
export const deleteAiGradingSessionMutation = (examId: string) =>
  defineMutation({
    mutationFn: (sessionId: string) =>
      window.electronAPI.aiGrading.deleteSession(sessionId),
    meta: {
      invalidates: [
        aiGradingSessionsQuery(examId).queryKey,
        myAiGradingUsageQuery().queryKey,
      ],
      errorMessage: "AI採点の記録を消せませんでした",
    },
  })

/** 資料の画像を取り込む（ファイルを保存するだけで DB には書かない） */
export const importAiMaterialImageMutation = () =>
  defineMutation({
    mutationFn: (
      input: Parameters<
        typeof window.electronAPI.aiGrading.importMaterialImage
      >[0]
    ) => window.electronAPI.aiGrading.importMaterialImage(input),
    meta: {
      writesDatabase: false,
      errorMessage: "資料の画像を取り込めませんでした",
    },
  })

/** 取り込んだが使わなかった資料の画像を消す（DB には書かない） */
export const discardAiMaterialImagesMutation = () =>
  defineMutation({
    mutationFn: (imagePaths: string[]) =>
      window.electronAPI.aiGrading.discardMaterialImages(imagePaths),
    meta: {
      writesDatabase: false,
      errorMessage: "使わなかった資料の画像を消せませんでした",
    },
  })

export const createAiGradingPolicyMutation = () =>
  defineMutation({
    mutationFn: (text: string) =>
      window.electronAPI.aiGrading.createPolicy(text),
    meta: {
      invalidates: [aiGradingPoliciesQuery().queryKey],
      errorMessage: "採点の方針を足せませんでした",
    },
  })

export const updateAiGradingPolicyMutation = () =>
  defineMutation({
    mutationFn: (input: { policyId: string; text: string }) =>
      window.electronAPI.aiGrading.updatePolicy(input),
    meta: {
      invalidates: [aiGradingPoliciesQuery().queryKey],
      errorMessage: "採点の方針を直せませんでした",
    },
  })

export const deleteAiGradingPolicyMutation = () =>
  defineMutation({
    mutationFn: (policyId: string) =>
      window.electronAPI.aiGrading.deletePolicy(policyId),
    meta: {
      invalidates: [aiGradingPoliciesQuery().queryKey],
      errorMessage: "採点の方針を消せませんでした",
    },
  })

/** AI が返した、採点の方針の書き直しの案 */
export type AiPolicyRevisionProposal = Awaited<
  ReturnType<typeof window.electronAPI.aiGrading.requestPolicyRevision>
>

/** 採点の方針の変更を AI に依頼する（案を受け取るだけで、DB には書かない） */
export const requestAiPolicyRevisionMutation = () =>
  defineMutation({
    mutationFn: (
      input: Parameters<
        typeof window.electronAPI.aiGrading.requestPolicyRevision
      >[0]
    ) => window.electronAPI.aiGrading.requestPolicyRevision(input),
    meta: {
      writesDatabase: false,
      errorMessage: "AI に変更を依頼できませんでした",
    },
  })

/** 書き直しの案を、採点の方針の一覧へまとめて適用する */
export const applyAiPolicyRevisionMutation = () =>
  defineMutation({
    mutationFn: (
      input: Parameters<
        typeof window.electronAPI.aiGrading.applyPolicyRevision
      >[0]
    ) => window.electronAPI.aiGrading.applyPolicyRevision(input),
    meta: {
      invalidates: [aiGradingPoliciesQuery().queryKey],
      errorMessage: "採点の方針を変更できませんでした",
    },
  })

/** 確認に選択肢で答える */
export const chooseAiGradingOptionMutation = (examId: string) =>
  defineMutation({
    mutationFn: (input: { confirmationId: string; optionId: string }) =>
      window.electronAPI.aiGrading.chooseOption(input),
    meta: {
      invalidates: [aiGradingSessionsQuery(examId).queryKey],
      errorMessage: "確認に答えられませんでした",
    },
  })

/** 確認に「その他」で答える（外部へ送り、確認に出した答案を判断し直させる） */
export const answerAiGradingOtherMutation = (examId: string) =>
  defineMutation({
    mutationFn: (input: { confirmationId: string; otherText: string }) =>
      window.electronAPI.aiGrading.answerOther(input),
    meta: {
      invalidates: [
        aiGradingSessionsQuery(examId).queryKey,
        myAiGradingUsageQuery().queryKey,
      ],
      errorMessage: "AI に判断し直させられませんでした",
    },
  })

/** 確認を終えて AI提案を完了する（「AI提案を画面で見る」） */
export const completeAiGradingProposalsMutation = (examId: string) =>
  defineMutation({
    mutationFn: (questionIds: string[]) =>
      window.electronAPI.aiGrading.completeProposals(questionIds),
    meta: {
      invalidates: [aiGradingSessionsQuery(examId).queryKey],
      errorMessage: "AI提案を完了できませんでした",
    },
  })

/** 採点方式の変更の提案を閉じる */
export const dismissAiGradingMethodSuggestionMutation = (examId: string) =>
  defineMutation({
    mutationFn: (questionId: string) =>
      window.electronAPI.aiGrading.dismissMethodSuggestion(questionId),
    meta: {
      invalidates: [aiGradingSessionsQuery(examId).queryKey],
      errorMessage: "採点方式の提案を閉じられませんでした",
    },
  })

/** AI提案を自分の採点に反映する */
export const adoptAiGradingMutation = (examId: string) =>
  defineMutation({
    mutationFn: (
      input: Parameters<typeof window.electronAPI.aiGrading.adopt>[0]
    ) => window.electronAPI.aiGrading.adopt(input),
    meta: {
      invalidates: [
        aiGradingSessionsQuery(examId).queryKey,
        questionScoresScope(examId),
      ],
      errorMessage: "AI提案を採点に反映できませんでした",
    },
  })

/**
 * AI採点の進み具合を購読する（main が設問の状態を変えるたびに届く）。届いたら回の一覧を取り直す。
 * 戻り値は購読を解く関数
 */
export const subscribeAiGradingProgress = (
  onProgress: Parameters<typeof window.electronAPI.aiGrading.onProgress>[0]
) => window.electronAPI.aiGrading.onProgress(onProgress)
