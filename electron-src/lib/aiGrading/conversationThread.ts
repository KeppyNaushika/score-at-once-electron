/**
 * AI採点の会話の筋（最初の判定の依頼1つと、それに続く会話の回）を読む（docs/vlm-grading-design.md §3-4b）。
 *
 * 会話は設問ごと・答案の束ごとに AI と行う。最初の判定の依頼（kind: judge）が筋の始まりで、
 * 続く回（kind: turn）は同じ答案と同じ番号で送る。ここでは、次の回に添える「これまでの会話」
 * 「今の判定」と、次の回を送るべきか（先生の新しい入力があるか）を、行から組み立てる。
 */

import {
  type ConversationEntry,
  type CurrentVerdictLine,
  DELEGATE_REST_TEXT,
} from "@/lib/shared/aiGrading/questionGrading"
import { SCORING_STATUS_LABELS } from "@/lib/shared/scoringStatusLabels"
import { toScoringStatus } from "@/types/scoringStatus.types"

import prisma from "../prisma/client"

const ACTIVE_STATUSES = new Set(["queued", "in_progress"])

/** 会話の筋を組むのに要る、設問の行 */
export async function loadConversationQuestion(questionId: string) {
  return prisma.aiGradingQuestion.findUniqueOrThrow({
    where: { id: questionId },
    include: {
      session: {
        include: {
          materials: { orderBy: { sortOrder: "asc" } },
          messages: { orderBy: { createdAt: "asc" } },
        },
      },
      cropRegion: {
        include: {
          scoreScale: {
            include: { levels: { orderBy: { sortOrder: "asc" } } },
          },
        },
      },
      requests: { orderBy: { createdAt: "asc" }, include: { answers: true } },
      judgments: { orderBy: { createdAt: "asc" } },
      confirmations: {
        orderBy: { sortOrder: "asc" },
        include: {
          options: { orderBy: { sortOrder: "asc" } },
          members: true,
        },
      },
    },
  })
}

export type ConversationQuestion = Awaited<
  ReturnType<typeof loadConversationQuestion>
>
type ConversationRequest = ConversationQuestion["requests"][number]

/** 設問の会話の筋（最初の判定の依頼ごとに、その筋の依頼を古い順に） */
export function threadsOf(question: ConversationQuestion): {
  judgeRequest: ConversationRequest
  requests: ConversationRequest[]
}[] {
  const judgeRequests = question.requests.filter(
    (request) => request.kind === "judge"
  )
  return judgeRequests.map((judgeRequest) => {
    const memberIds = new Set(
      judgeRequest.answers.map((answer) => answer.examStudentId)
    )
    return {
      judgeRequest,
      requests: question.requests.filter(
        (request) =>
          request.id === judgeRequest.id ||
          (request.kind !== "judge" &&
            request.answers.length > 0 &&
            request.answers.every((answer) =>
              memberIds.has(answer.examStudentId)
            ))
      ),
    }
  })
}

const verdictText = (
  verdict: {
    status: string
    partialScore: unknown
    scaleLevelId: string | null
  },
  scaleLevels: readonly { id: string; label: string }[]
): string => {
  const status = toScoringStatus(verdict.status)
  if (status === "evaluated") {
    const label =
      scaleLevels.find((scaleLevel) => scaleLevel.id === verdict.scaleLevelId)
        ?.label ?? ""
    return `類型 ${label === "" ? "（記号なし）" : label}`
  }
  return verdict.partialScore === null || verdict.partialScore === undefined
    ? SCORING_STATUS_LABELS[status]
    : `${SCORING_STATUS_LABELS[status]} ${Number(verdict.partialScore)}点`
}

/**
 * 確認への先生の答えの言い方（AI に伝える文）。選んだ扱いには、それで決まる判定（例「部分点 2点」）を添える。
 * 選択肢の名前だけ（「部分点にする」）では点数が伝わらず、AI が同じことを聞き直すため
 */
function answerText(
  confirmation: ConversationQuestion["confirmations"][number],
  scaleLevels: readonly { id: string; label: string }[]
): string {
  const chosen = confirmation.options.find((option) => option.chosen)
  const chosenText = chosen
    ? `「${chosen.label}」（${verdictText(
        {
          status: chosen.setStatus,
          partialScore: chosen.setScore,
          scaleLevelId: chosen.setScaleLevelId,
        },
        scaleLevels
      )}）`
    : "「」"
  if (confirmation.delegatedAt) {
    return `AI に任せる（おすすめの${chosenText}で決める）`
  }
  if (confirmation.insistedAt) {
    return "この論点はこだわる（答案ごとに細かく確かめたい）"
  }
  if (chosen) return chosenText
  return confirmation.otherText
}

/** 筋の、これまでの会話（古い順） */
export function conversationEntriesOf(
  question: ConversationQuestion,
  threadRequests: readonly ConversationRequest[]
): ConversationEntry[] {
  const requestIds = new Set(threadRequests.map((request) => request.id))
  const numberOf = new Map(
    threadRequests[0]?.answers.map((answer) => [
      answer.examStudentId,
      answer.answerNumber,
    ]) ?? []
  )
  const scaleLevels = question.cropRegion.scoreScale?.levels ?? []
  const timed: { at: Date; entry: ConversationEntry }[] = []
  threadRequests
    .filter((request) => request.status === "ended")
    .forEach((request) => {
      const at = request.endedAt ?? request.updatedAt
      if (request.replyText !== "") {
        timed.push({ at, entry: { kind: "ai", text: request.replyText } })
      }
    })
  question.confirmations
    .filter((confirmation) => requestIds.has(confirmation.requestId))
    .forEach((confirmation) => {
      timed.push({
        at: confirmation.createdAt,
        entry: {
          kind: "question",
          title: confirmation.title,
          questionText: confirmation.questionText,
          answerNumbers: confirmation.members.flatMap((member) => {
            const answerNumber = numberOf.get(member.examStudentId)
            return answerNumber === undefined ? [] : [answerNumber]
          }),
          blocking: confirmation.blocking,
        },
      })
      if (confirmation.answeredAt) {
        timed.push({
          at: confirmation.answeredAt,
          entry: {
            kind: "answer",
            title: confirmation.title,
            answer: answerText(confirmation, scaleLevels),
          },
        })
      }
    })
  question.session.messages
    .filter(
      (message) =>
        message.questionId === null || message.questionId === question.id
    )
    .forEach((message) => {
      timed.push({
        at: message.createdAt,
        entry: { kind: "teacher", text: message.text },
      })
    })
  return timed
    .sort((left, right) => left.at.getTime() - right.at.getTime())
    .map((item) => item.entry)
}

/** 筋の答案の、今の判定（新しい依頼の判定が効き、確認で選んだ扱いが優先する） */
export function currentVerdictsOf(
  question: ConversationQuestion,
  threadRequests: readonly ConversationRequest[]
): CurrentVerdictLine[] {
  const judgeRequest = threadRequests[0]
  if (!judgeRequest) return []
  const requestOrder = new Map(
    threadRequests.map((request, index) => [request.id, index])
  )
  const scaleLevels = question.cropRegion.scoreScale?.levels ?? []
  const latest = new Map<
    string,
    { order: number; label: string; provisional: boolean }
  >()
  question.judgments.forEach((judgment) => {
    const order = requestOrder.get(judgment.requestId)
    if (order === undefined) return
    const previous = latest.get(judgment.examStudentId)
    if (previous && previous.order > order) return
    latest.set(judgment.examStudentId, {
      order,
      label: verdictText(judgment, scaleLevels),
      provisional: judgment.provisional,
    })
  })
  question.confirmations.forEach((confirmation) => {
    const chosen = confirmation.options.find((option) => option.chosen)
    if (!chosen) return
    confirmation.members.forEach((member) => {
      latest.set(member.examStudentId, {
        order: Number.MAX_SAFE_INTEGER,
        label: verdictText(
          {
            status: chosen.setStatus,
            partialScore: chosen.setScore,
            scaleLevelId: chosen.setScaleLevelId,
          },
          scaleLevels
        ),
        provisional: false,
      })
    })
  })
  return [...judgeRequest.answers]
    .sort((left, right) => left.answerNumber - right.answerNumber)
    .map((answer) => {
      const verdict = latest.get(answer.examStudentId)
      return {
        answerNumber: answer.answerNumber,
        verdictLabel: verdict?.label ?? null,
        provisional: verdict?.provisional ?? false,
      }
    })
}

/**
 * 筋に、次の回を送るべき先生の新しい入力があるか。最後の回より後に、先生が発言したか、
 * 確認に答えたかを見る。確認への答えだけなら、その筋の確認が全部答え済みになるまで待つ
 * （まとめて1回で送る）。AI が判断している最中なら送らない（終わってから見直す）
 */
export function pendingInputOf(
  question: ConversationQuestion,
  threadRequests: readonly ConversationRequest[]
): { shouldContinue: boolean; delegateRest: boolean } {
  const none = { shouldContinue: false, delegateRest: false }
  if (threadRequests.some((request) => ACTIVE_STATUSES.has(request.status))) {
    return none
  }
  const last = threadRequests.at(-1)
  if (!last || last.status !== "ended") return none
  const since = last.createdAt.getTime()
  const requestIds = new Set(threadRequests.map((request) => request.id))
  const confirmations = question.confirmations.filter((confirmation) =>
    requestIds.has(confirmation.requestId)
  )
  const newMessages = question.session.messages.filter(
    (message) =>
      (message.questionId === null || message.questionId === question.id) &&
      message.createdAt.getTime() > since
  )
  const hasNewAnswer = confirmations.some(
    (confirmation) =>
      confirmation.answeredAt !== null &&
      confirmation.answeredAt.getTime() > since
  )
  const hasUnanswered = confirmations.some(
    (confirmation) => confirmation.answeredAt === null
  )
  const delegateRest = newMessages.some(
    (message) => message.text === DELEGATE_REST_TEXT
  )
  return {
    shouldContinue: newMessages.length > 0 || (hasNewAnswer && !hasUnanswered),
    delegateRest,
  }
}
