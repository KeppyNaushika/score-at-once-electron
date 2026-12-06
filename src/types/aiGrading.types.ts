/**
 * AI採点（VLM 採点）の、DB に String で保存する列の値の集合の唯一の定義源。
 *
 * SQLite(Prisma) は enum を持たないので、AI採点の表の文字列の列が取りうる値はここにしか無い
 * （docs/vlm-grading-design.md）。境界（lib の返り値）で `to*` を通して union へ倒し、
 * renderer は union として扱う。
 *
 * AI の判定そのもの（`AiGradingJudgment.status`）は QuestionScore と同じ `ScoringStatus`
 * （`scoringStatus.types.ts`）なので、ここには置かない。
 */

import { defineStringUnion } from "./stringUnion"

/** 送り方。依頼をすぐに送るか、事業者のバッチに預けるか */
export const AI_GRADING_RUN_MODES = ["realtime", "batch"] as const
export type AiGradingRunMode = (typeof AI_GRADING_RUN_MODES)[number]
export const { is: isAiGradingRunMode } = defineStringUnion(
  AI_GRADING_RUN_MODES,
  "realtime"
)

/**
 * 回の設問の状態（AI とのやり取りの進み具合）。queued → judging → judged が正常の流れ。
 * 確認の「その他」で判断し直させている間は rejudging。外れ値は failed に倒す
 * （知らない状態の設問を「まだ動いている」と見せないため）
 */
const AI_GRADING_QUESTION_STATUSES = [
  "queued",
  "judging",
  "judged",
  "rejudging",
  "failed",
] as const
export type AiGradingQuestionStatus =
  (typeof AI_GRADING_QUESTION_STATUSES)[number]
export const { to: toAiGradingQuestionStatus } = defineStringUnion(
  AI_GRADING_QUESTION_STATUSES,
  "failed"
)

/**
 * AI採点の進み具合の知らせ。main が設問の状態を変えるたびに `aiGrading:progress` で全ウィンドウへ
 * 押し出す。中身は知らせだけで、画面は回の一覧を取り直して読む。
 *
 * `stream` があるのは、その場で送った依頼の返事が届いている途中の知らせ（DB は変わっていない）。
 * 画面は取り直さず、依頼ごとの途中の様子として覚えておくだけにする
 */
export interface AiGradingProgress {
  sessionId: string
  /** 変わった設問（メモリの見直しのように、設問に属さない知らせなら null） */
  questionId: string | null
  stream?: AiGradingStreamProgress
}

/** 届いている途中の返事の様子（Anthropic のその場の送信だけ） */
export interface AiGradingStreamProgress {
  requestId: string
  /** thinking = AI が考えている（判定はまだ書いていない）／ writing = 判定を書いている */
  phase: "thinking" | "writing"
  /** 書き終えた判定の数（途中の返事から数えた目安） */
  judgedCount: number
}
