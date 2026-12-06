/**
 * AI採点の会話（回全体で1本）を、時刻の順に並ぶチャットの行にする（docs/vlm-grading-design.md §3-4b）。
 * main は行をそのまま返し、ここで組み立てる（計算は renderer 側）。
 *
 * - AI が答案を送った・返事（説明）・確認（問い）・採点方式の問い・失敗は AI の行
 * - 先生が入力欄に書いた発言は先生の行（確認への答えは、確認の行の中に添える）
 */

import type { AiGradingAsk } from "@/lib/shared/aiGrading/questionGrading"
import { type AiGradingSessionRow } from "@/queries/aiGrading"

import {
  type AiGradingConfirmationRow,
  type AiGradingQuestionRow,
  isConfirmationAnswered,
} from "./aiProposals"

export type AiChatItem =
  | {
      /** アプリが AI に送ったこと（依頼1回分。会話の最初の回か、次の回） */
      kind: "sent"
      key: string
      at: number
      question: AiGradingQuestionRow
      request: AiGradingQuestionRow["requests"][number]
    }
  | {
      kind: "reply"
      key: string
      at: number
      question: AiGradingQuestionRow
      request: AiGradingQuestionRow["requests"][number]
      text: string
      /** その設問の最後の返事か（判定の概要と費用を添える） */
      isLatest: boolean
    }
  | {
      /** AI が同じ回に出した確認（一度に聞かれたもの。チャットではタブで横に並べる） */
      kind: "confirmationGroup"
      key: string
      at: number
      question: AiGradingQuestionRow
      confirmations: AiGradingConfirmationRow[]
    }
  | {
      kind: "methodSuggestion"
      key: string
      at: number
      question: AiGradingQuestionRow
    }
  | {
      kind: "failure"
      key: string
      at: number
      question: AiGradingQuestionRow
      errorMessage: string
      /** 送り直せるか（その設問の最後の回の失敗で、設問が失敗のまま） */
      canRetry: boolean
    }
  | {
      kind: "teacher"
      key: string
      at: number
      text: string
      /** 名指した設問の id と名前（回の全設問なら null） */
      questionId: string | null
      questionLabel: string | null
    }
  | {
      /** メモリの見直し（アプリの知らせ。§3-4c） */
      kind: "memoryUpdate"
      key: string
      at: number
      update: AiGradingSessionRow["memoryUpdates"][number]
    }

const timeOf = (date: Date | string) => new Date(date).getTime()

/** 回の会話を、時刻の順のチャットの行にする */
export function chatItemsOf(session: AiGradingSessionRow): AiChatItem[] {
  const items: AiChatItem[] = []
  session.questions.forEach((question) => {
    question.requests.forEach((request) => {
      items.push({
        kind: "sent",
        key: `sent-${request.id}`,
        at: timeOf(request.createdAt),
        question,
        request,
      })
    })
    const replies = question.requests.filter(
      (request) => request.status === "ended" && request.replyText !== ""
    )
    replies.forEach((request, index) => {
      items.push({
        kind: "reply",
        key: `reply-${request.id}`,
        at: timeOf(request.endedAt ?? request.updatedAt),
        question,
        request,
        text: request.replyText,
        isLatest: index === replies.length - 1,
      })
    })
    const firstReply = replies[0]
    if (
      firstReply &&
      question.suggestedScoringMethod !== "" &&
      question.suggestedScoringMethod !== question.cropRegion.scoringMethod
    ) {
      items.push({
        kind: "methodSuggestion",
        key: `method-${question.id}`,
        // 最初の返事のすぐ後に置く
        at: timeOf(firstReply.endedAt ?? firstReply.updatedAt) + 1,
        question,
      })
    }
    question.requests.forEach((request) => {
      const confirmations = question.confirmations.filter(
        (confirmation) => confirmation.requestId === request.id
      )
      if (confirmations.length === 0) return
      items.push({
        kind: "confirmationGroup",
        key: `confirmations-${request.id}`,
        // 返事の文の後に置く。確認は回が終わる（endedAt）より先に保存されるので、終わった時刻を基準にする
        at:
          Math.max(
            timeOf(confirmations[0].createdAt),
            timeOf(request.endedAt ?? confirmations[0].createdAt)
          ) + 2,
        question,
        confirmations,
      })
    })
    question.requests
      .filter(
        (request) =>
          (request.status === "failed" || request.status === "canceled") &&
          request.errorMessage !== ""
      )
      .forEach((request) => {
        items.push({
          kind: "failure",
          key: `failure-${request.id}`,
          at: timeOf(request.endedAt ?? request.updatedAt),
          question,
          errorMessage: request.errorMessage,
          canRetry:
            question.status === "failed" &&
            question.requests.at(-1)?.id === request.id,
        })
      })
  })
  session.messages.forEach((message) => {
    items.push({
      kind: "teacher",
      key: `teacher-${message.id}`,
      at: timeOf(message.createdAt),
      text: message.text,
      questionId: message.questionId,
      questionLabel:
        session.questions.find((question) => question.id === message.questionId)
          ?.cropRegion.label ?? null,
    })
  })
  session.memoryUpdates.forEach((update) => {
    if (memoryUpdateHeadline(update) === null) return
    items.push({
      kind: "memoryUpdate",
      key: `memory-${update.id}`,
      // 見直しを始めたときの位置に置く（終わっても動かさない）
      at: timeOf(update.createdAt),
      update,
    })
  })
  return items.sort((left, right) => left.at - right.at)
}

type MemoryUpdateRow = AiGradingSessionRow["memoryUpdates"][number]
type MemoryChangeRow = MemoryUpdateRow["changes"][number]

/** 変更がすべて追加か（「追加する」と聞くか、「変える」と聞くか） */
export function isAddOnlyMemoryUpdate(
  changes: readonly MemoryChangeRow[]
): boolean {
  return changes.every((change) => change.beforeText === "")
}

/**
 * メモリの見直しの見出し（チャットに出さないなら null）。
 * 採点の AI が挙げて、変えることが無かった見直しは出さない（先生が頼んでいないので知らせない）
 */
export function memoryUpdateHeadline(update: MemoryUpdateRow): string | null {
  const isAddOnly = isAddOnlyMemoryUpdate(update.changes)
  switch (update.status) {
    case "running":
      return "メモリを見直しています"
    case "proposed":
      return isAddOnly ? "メモリに追加しますか？" : "メモリをこう変えますか？"
    case "applied":
      return isAddOnly ? "メモリに追加しました" : "メモリを更新しました"
    case "dismissed":
      return isAddOnly
        ? "メモリに追加しませんでした"
        : "メモリを変えませんでした"
    case "none":
      return update.trigger === "teacher"
        ? `メモリは変えませんでした${update.replyText === "" ? "" : `：${update.replyText}`}`
        : null
    case "failed":
      return "メモリを見直せませんでした"
    default:
      return null
  }
}

/** メモリの変更を1行ずつの文にする（追加・書き換え・削除） */
export function memoryChangeLines(
  changes: readonly MemoryChangeRow[]
): string[] {
  return changes.map((change) => {
    if (change.beforeText === "") return `「${change.afterText}」`
    if (change.afterText === "") return `消す：「${change.beforeText}」`
    return `「${change.beforeText}」→「${change.afterText}」`
  })
}

/**
 * 答え待ちの確認（回の全設問）。先に詰める論点を先に、そのあとは聞かれた順（同じ回なら AI が並べた順）
 */
export function pendingConfirmationsOf(
  questions: readonly AiGradingQuestionRow[]
): {
  question: AiGradingQuestionRow
  confirmation: AiGradingConfirmationRow
}[] {
  const pending = questions.flatMap((question) =>
    question.confirmations
      .filter((confirmation) => !isConfirmationAnswered(confirmation))
      .map((confirmation) => ({ question, confirmation }))
  )
  return pending
    .map((entry, index) => ({ entry, index }))
    .sort(
      (left, right) =>
        Number(right.entry.confirmation.blocking) -
          Number(left.entry.confirmation.blocking) ||
        timeOf(left.entry.confirmation.createdAt) -
          timeOf(right.entry.confirmation.createdAt) ||
        left.index - right.index
    )
    .map(({ entry }) => entry)
}

/** 確認に先生が答えた中身（画面の吹き出しに出す文。答えていなければ null） */
export function confirmationAnswerText(
  confirmation: AiGradingConfirmationRow
): string | null {
  if (confirmation.answeredAt === null) return null
  const chosen = confirmation.options.find((option) => option.chosen)
  if (confirmation.delegatedAt) {
    return chosen ? `AI に任せる（${chosen.label}）` : "AI に任せる"
  }
  if (confirmation.insistedAt) return "この論点はこだわる"
  if (chosen) return chosen.label
  return confirmation.otherText === "" ? null : confirmation.otherText
}

/** 設問の答案に、AI に送ったときの番号を付ける（最初の回の番号。会話の間は変わらない） */
export function answerNumberOf(
  question: AiGradingQuestionRow,
  examStudentId: string
): number | null {
  for (const request of question.requests) {
    if (request.kind !== "judge") continue
    const answer = request.answers.find(
      (candidate) => candidate.examStudentId === examStudentId
    )
    if (answer) return answer.answerNumber
  }
  return null
}

/** アプリが AI に送ったことの1段（チャットに左寄せで1行ずつ出す。詳細はホバーで出す） */
export interface SentStep {
  key: string
  text: string
  /** ホバーで出す詳細（1行ずつ） */
  details: string[]
  /** この段の右に、依頼の料金を出すか（AI に送った段だけ） */
  showsCost: boolean
}

/**
 * アプリが AI に送ったことを、送ったとおりに段に分ける。
 * 最初の回: ①答案を一覧画像にまとめた（氏名欄・番号欄の塗りつぶし、仮の番号）②画像と指示の文を AI に送信した。
 * 次の回: これまでの会話と今の判定の一覧（文）を、前回と同じ画像と指示の文に添えて送信した
 */
export function sentSteps(input: {
  isFirstTurn: boolean
  /** AI に頼んだこと */
  ask: AiGradingAsk
  answerCount: number
  sheetCount: number
  hasModelAnswerImage: boolean
  materialCount: number
  hasPolicy: boolean
  hasNotes: boolean
  isBatch: boolean
  /** 送信先（「claude-opus-5-5」など） */
  model: string
  /** 使ったトークン数（まだ返事が無ければ null） */
  usage: {
    inputTokens: number
    outputTokens: number
    cacheReadTokens: number
    cacheWriteTokens: number
  } | null
}): SentStep[] {
  const sheetText =
    input.sheetCount > 0 ? `一覧画像 ${input.sheetCount}枚` : "一覧画像"
  const images = [
    input.hasModelAnswerImage ? "模範解答の画像" : "",
    input.materialCount > 0 ? `資料の画像 ${input.materialCount}枚` : "",
    sheetText,
  ].filter(Boolean)
  const instruction = [
    "設問と配点",
    input.hasPolicy ? "メモリ" : "",
    input.hasNotes ? "気をつけてほしいこと" : "",
  ]
    .filter(Boolean)
    .join("・")
  const sendDetails = [
    `指示の文（${instruction}）も一緒に送っています。`,
    `送信先のモデル：${input.model}`,
    ...(input.usage
      ? [
          `トークン：入力 ${input.usage.inputTokens.toLocaleString()}・出力 ${input.usage.outputTokens.toLocaleString()}・キャッシュの読み出し ${input.usage.cacheReadTokens.toLocaleString()}・キャッシュへの書き込み ${input.usage.cacheWriteTokens.toLocaleString()}`,
        ]
      : []),
  ]
  const askStep = askStepOf(input.ask, input.answerCount)
  if (input.isFirstTurn) {
    return [
      {
        key: "sheets",
        text: `答案 ${input.answerCount}件を${sheetText}にまとめました`,
        details: [
          "氏名欄・番号欄は灰色で塗りつぶしています。",
          `生徒の代わりに、無作為に振った仮の番号（1〜${input.answerCount}）を付けています。番号と生徒の対応は、このPCの中にだけあります。`,
          "答案は拡大せず、解答欄だけを少し広めに切り出しています。",
        ],
        showsCost: false,
      },
      {
        key: "send",
        text: `${images.join("・")}を${input.isBatch ? " AI に預けました（バッチ）" : " AI に送信しました"}`,
        details: sendDetails,
        showsCost: true,
      },
      askStep,
    ]
  }
  return [
    {
      key: "send",
      // 最初の回が失敗して送り直したときは、会話はまだ無く、最初の回と同じものを送る
      text:
        input.ask === "first"
          ? `${images.join("・")}を AI に送り直しました`
          : "これまでの会話と今の判定の一覧を AI に送信しました",
      details: [
        `前回と同じ${images.join("・")}も一緒に送っています（前回と同じ部分は、AI 側で読み直しが安く済む仕組みを使っています）。`,
        ...sendDetails,
      ],
      showsCost: true,
    },
    askStep,
  ]
}

/** AI に頼んだことの段（何件の判定が返るはずかも、ここで伝える） */
function askStepOf(ask: AiGradingAsk, answerCount: number): SentStep {
  switch (ask) {
    case "first":
      return {
        key: "ask",
        text: "判定できる答案の判定と、先に確かめたいことの確認を頼みました",
        details: [
          "何件を判定するかは AI が決めます。",
          "先に確かめたい論点に関わる答案は、先生の答えを待ってから判定します。",
          "それ以外の答案は、迷うものもおすすめの扱いで仮に判定します（「仮」の印が付きます）。",
          "確認は多くても3件です。",
        ],
        showsCost: false,
      }
    case "changes":
      return {
        key: "ask",
        text: "先生の答えや発言を踏まえて、変わる判定だけを返すよう頼みました",
        details: [
          "変わらない判定は返ってきません。",
          "まだ判定していない答案は、決められるようになったら判定します。",
          "次に確かめたいことがあれば、確認として返ってきます。",
        ],
        showsCost: false,
      }
    case "all":
      return {
        key: "ask",
        text: `答案 ${answerCount}件すべての判定を確定するよう頼みました`,
        details: [
          "先生が残りを任せたので、確認は返ってきません。",
          "仮の判定も含めて、すべての答案の判定を返させます。欠けていれば失敗として扱います。",
        ],
        showsCost: false,
      }
  }
}

/** チャットの時刻（今日なら「14:32」、ほかの日なら「12/5 14:32」） */
export function formatChatTime(
  date: Date | string | number,
  now: Date
): string {
  const time = new Date(date)
  const hourMinute = `${time.getHours()}:${String(time.getMinutes()).padStart(2, "0")}`
  const isToday =
    time.getFullYear() === now.getFullYear() &&
    time.getMonth() === now.getMonth() &&
    time.getDate() === now.getDate()
  return isToday
    ? hourMinute
    : `${time.getMonth() + 1}/${time.getDate()} ${hourMinute}`
}
