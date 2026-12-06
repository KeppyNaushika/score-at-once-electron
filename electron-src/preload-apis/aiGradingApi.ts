import type { AiGradingProgress } from "@/types/aiGrading.types"

import { bind } from "./invoke"
import { subscribe } from "./subscribe"

/**
 * AI採点（VLM 採点）の IPC API（回・採点の方針・資料の画像・確認・反映）。
 *
 * 事業者の同意とキーの口は別の API にある。API キーを返すメソッドは無い。
 */
export function createAiGradingApi() {
  return {
    aiGrading: {
      listSessions: bind("aiGrading:listSessions"),
      listMyUsage: bind("aiGrading:listMyUsage"),
      start: bind("aiGrading:start"),
      cancel: bind("aiGrading:cancel"),
      deleteSession: bind("aiGrading:deleteSession"),
      importMaterialImage: bind("aiGrading:importMaterialImage"),
      discardMaterialImages: bind("aiGrading:discardMaterialImages"),
      listPolicies: bind("aiGrading:listPolicies"),
      createPolicy: bind("aiGrading:createPolicy"),
      updatePolicy: bind("aiGrading:updatePolicy"),
      deletePolicy: bind("aiGrading:deletePolicy"),
      requestPolicyRevision: bind("aiGrading:requestPolicyRevision"),
      applyPolicyRevision: bind("aiGrading:applyPolicyRevision"),
      chooseOption: bind("aiGrading:chooseOption"),
      answerOther: bind("aiGrading:answerOther"),
      delegateConfirmation: bind("aiGrading:delegateConfirmation"),
      insistConfirmation: bind("aiGrading:insistConfirmation"),
      sendMessage: bind("aiGrading:sendMessage"),
      delegateRest: bind("aiGrading:delegateRest"),
      retryQuestion: bind("aiGrading:retryQuestion"),
      addToMemory: bind("aiGrading:addToMemory"),
      applyMemoryUpdate: bind("aiGrading:applyMemoryUpdate"),
      dismissMemoryUpdate: bind("aiGrading:dismissMemoryUpdate"),
      adopt: bind("aiGrading:adopt"),
      completeProposals: bind("aiGrading:completeProposals"),
      dismissMethodSuggestion: bind("aiGrading:dismissMethodSuggestion"),

      /** 進み具合（設問の状態が変わるたび）を購読する。外すのは戻り値を呼ぶ */
      onProgress: (callback: (progress: AiGradingProgress) => void) =>
        subscribe("aiGrading:progress", callback),
    },
  }
}
