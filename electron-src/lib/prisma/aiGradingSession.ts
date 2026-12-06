/**
 * AI採点の回・採点の方針・判定・確認の読み書き（docs/vlm-grading-design.md）。
 *
 * 回は始めた教員のもので、タブも先生ごとに自分の回だけを見る。確認への答えも、反映も、
 * 回の持ち主だけができる（操作者は IPC の側が認証ストアから決めて渡す）。
 *
 * 確認待ちか・AI提案ができたか・どの判定が効くか（確認で選んだ選択肢が判定に優先する）は、
 * 行から画面が読む（main は元の行を返すだけ）。
 */

import { Prisma } from "@prisma/client"

import type {
  AiGradingAsk,
  GradingVerdict,
  MethodSuggestion,
  ValidatedConfirmation,
  ValidatedJudgment,
} from "@/lib/shared/aiGrading/questionGrading"

import prisma from "./client"

/** 回を画面へ返すときの木（設問・依頼・判定・確認） */
export const aiGradingSessionInclude = {
  materials: { orderBy: { sortOrder: "asc" } },
  messages: { orderBy: { createdAt: "asc" } },
  memoryUpdates: {
    orderBy: { createdAt: "asc" },
    include: { changes: { orderBy: { sortOrder: "asc" } } },
  },
  questions: {
    orderBy: { sortOrder: "asc" },
    include: {
      cropRegion: {
        include: {
          scoreScale: {
            include: { levels: { orderBy: { sortOrder: "asc" } } },
          },
        },
      },
      // 送った答案の対応表も載せる（進み具合の件数と、判断し直しがどの確認のものかを画面が読む）
      requests: {
        orderBy: { createdAt: "asc" },
        include: {
          answers: true,
          replyAnswers: { orderBy: { sortOrder: "asc" } },
        },
      },
      judgments: { orderBy: { createdAt: "asc" } },
      confirmations: {
        orderBy: { sortOrder: "asc" },
        include: {
          options: { orderBy: { sortOrder: "asc" } },
          members: true,
        },
      },
    },
  },
} satisfies Prisma.AiGradingSessionInclude

export type AiGradingSessionRow = Prisma.AiGradingSessionGetPayload<{
  include: typeof aiGradingSessionInclude
}>

/** その試験で、その教員が始めた AI採点の回（新しい順） */
export async function listAiGradingSessions(
  examId: string,
  userId: string
): Promise<AiGradingSessionRow[]> {
  return prisma.aiGradingSession.findMany({
    where: { examId, userId },
    include: aiGradingSessionInclude,
    orderBy: { createdAt: "desc" },
  })
}

// ── 採点の方針（教員ごと） ──────────────────────────────

/** その教員の採点の方針（並び順） */
export async function listAiGradingPolicies(userId: string) {
  return prisma.aiGradingPolicy.findMany({
    where: { userId },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  })
}

const requirePolicyText = (text: string): string => {
  const trimmed = text.trim()
  if (trimmed === "") throw new Error("メモリの文を書いてください")
  return trimmed
}

/** 方針を1つ足す（並びの最後） */
export async function createAiGradingPolicy(text: string, userId: string) {
  const last = await prisma.aiGradingPolicy.findFirst({
    where: { userId },
    orderBy: { sortOrder: "desc" },
  })
  return prisma.aiGradingPolicy.create({
    data: {
      userId,
      text: requirePolicyText(text),
      sortOrder: (last?.sortOrder ?? -1) + 1,
    },
  })
}

/** 自分の方針の文を直す */
export async function updateAiGradingPolicy(
  input: { policyId: string; text: string },
  userId: string
) {
  const updated = await prisma.aiGradingPolicy.updateMany({
    where: { id: input.policyId, userId },
    data: { text: requirePolicyText(input.text) },
  })
  if (updated.count === 0) throw new Error("メモリが見つかりません")
}

/** 自分の方針を消す */
export async function deleteAiGradingPolicy(policyId: string, userId: string) {
  await prisma.aiGradingPolicy.deleteMany({ where: { id: policyId, userId } })
}

/**
 * AI の案（または先生が直した一覧）を、方針の一覧へまとめて適用する。
 * 一覧に無い方針は消し、ある方針は文と並びを直し、id の無い行は足す。
 * 依頼したときの方針（basePolicyIds）から一覧が変わっていたら適用しない（別の画面で直したものを消さない）
 */
export async function applyAiGradingPolicyRevision(
  input: {
    basePolicyIds: string[]
    policies: { policyId: string | null; text: string }[]
  },
  userId: string
) {
  const texts = input.policies.map((policy) => requirePolicyText(policy.text))
  await prisma.$transaction(async (tx) => {
    const current = await tx.aiGradingPolicy.findMany({ where: { userId } })
    const currentIds = new Set(current.map((policy) => policy.id))
    if (
      currentIds.size !== input.basePolicyIds.length ||
      input.basePolicyIds.some((policyId) => !currentIds.has(policyId))
    ) {
      throw new Error(
        "AI への依頼後にメモリが変更されました。もう一度依頼してください"
      )
    }
    const keptIds = new Set(
      input.policies.flatMap((policy) =>
        policy.policyId === null ? [] : [policy.policyId]
      )
    )
    if ([...keptIds].some((policyId) => !currentIds.has(policyId))) {
      throw new Error("メモリが見つかりません")
    }
    await tx.aiGradingPolicy.deleteMany({
      where: { userId, id: { notIn: [...keptIds] } },
    })
    for (const [sortOrder, policy] of input.policies.entries()) {
      if (policy.policyId === null) {
        await tx.aiGradingPolicy.create({
          data: { userId, text: texts[sortOrder], sortOrder },
        })
      } else {
        await tx.aiGradingPolicy.update({
          where: { id: policy.policyId },
          data: { text: texts[sortOrder], sortOrder },
        })
      }
    }
  })
}

// ── 回を作る ──────────────────────────────

/** 回を作る材料（検証は呼び出し側で済ませてある） */
export interface CreateAiGradingSessionData {
  examId: string
  provider: string
  model: string
  effort: string
  mode: string
  notes: string
  policyText: string
  allowMethodSuggestion: boolean
  /** 添付した資料の画像（データディレクトリからの相対パス、並び順） */
  materialImagePaths: string[]
  /** 選んだ設問（並び順）。送った時点の配点と方式を写す */
  questions: {
    cropRegionId: string
    points: number | null
    scoringMethod: string
    partialScoreStep: number
  }[]
}

/** 回・資料・設問の行を作る */
export async function createAiGradingSession(
  data: CreateAiGradingSessionData,
  userId: string
) {
  return prisma.aiGradingSession.create({
    data: {
      examId: data.examId,
      userId,
      provider: data.provider,
      model: data.model,
      effort: data.effort,
      mode: data.mode,
      notes: data.notes,
      policyText: data.policyText,
      allowMethodSuggestion: data.allowMethodSuggestion,
      materials: {
        create: data.materialImagePaths.map((imagePath, index) => ({
          imagePath,
          sortOrder: index,
        })),
      },
      questions: {
        create: data.questions.map((question, index) => ({
          cropRegionId: question.cropRegionId,
          points:
            question.points === null
              ? null
              : new Prisma.Decimal(question.points),
          scoringMethod: question.scoringMethod,
          partialScoreStep: new Prisma.Decimal(question.partialScoreStep),
          sortOrder: index,
        })),
      },
    },
    include: {
      materials: { orderBy: { sortOrder: "asc" } },
      questions: { orderBy: { sortOrder: "asc" } },
    },
  })
}

// ── 依頼と結果（ジョブが使う） ──────────────────────────────

/** 依頼を作る（送る答案と番号の対応も一緒に書く） */
export async function createAiGradingRequest(input: {
  questionId: string
  /** judge = 会話の最初の回（判定）、turn = 会話の次の回 */
  kind: "judge" | "turn"
  /** AI に頼んだこと */
  ask: AiGradingAsk
  submittedClientId: string
  answers: { examStudentId: string; answerNumber: number }[]
  /** 送る答案の一覧画像の枚数 */
  sheetCount: number
}) {
  return prisma.aiGradingRequest.create({
    data: {
      questionId: input.questionId,
      kind: input.kind,
      ask: input.ask,
      submittedClientId: input.submittedClientId,
      sheetCount: input.sheetCount,
      answers: { create: input.answers },
    },
  })
}

/** 設問の状態を書く */
export async function setAiGradingQuestionStatus(
  questionId: string,
  status: string,
  errorMessage = ""
) {
  await prisma.aiGradingQuestion.update({
    where: { id: questionId },
    data: { status, errorMessage },
  })
}

/** 依頼の状態・使用量を書く */
export async function updateAiGradingRequest(
  requestId: string,
  data: Prisma.AiGradingRequestUpdateInput
) {
  await prisma.aiGradingRequest.update({ where: { id: requestId }, data })
}

/** ジョブが依頼を処理するときに読む木（設問・回・設問の行・番号の対応） */
export async function getAiGradingRequestForProcessing(requestId: string) {
  return prisma.aiGradingRequest.findUnique({
    where: { id: requestId },
    include: {
      answers: true,
      question: {
        include: {
          session: {
            include: { materials: { orderBy: { sortOrder: "asc" } } },
          },
          cropRegion: {
            include: {
              examPage: true,
              scoreScale: {
                include: { levels: { orderBy: { sortOrder: "asc" } } },
              },
            },
          },
        },
      },
    },
  })
}

/** 点を Decimal の列へ */
const toDecimal = (score: number | null) =>
  score === null ? null : new Prisma.Decimal(score)

const verdictColumns = (verdict: GradingVerdict) => ({
  status: verdict.status,
  partialScore: toDecimal(verdict.partialScore),
  scaleLevelId: verdict.scaleLevelId,
})

/**
 * 依頼の結果（判定と確認）を書く。番号は依頼の対応表で受験者へ戻す。
 * 依頼を終わった状態にし、使用量を書く
 */
export async function saveAiGradingResult(input: {
  requestId: string
  questionId: string
  examStudentIdByNumber: ReadonlyMap<number, string>
  /** AI から先生への説明 */
  replyText: string
  /** 説明で触れた答案の番号（チャットに画像を出す） */
  shownAnswerNumbers: readonly number[]
  judgments: readonly ValidatedJudgment[]
  confirmations: readonly ValidatedConfirmation[]
  /** 採点方式の変更の提案（無ければ null）。設問にまだ提案が無いときだけ書く */
  methodSuggestion: MethodSuggestion | null
  usage: {
    inputTokens: number
    outputTokens: number
    cacheReadTokens: number
    cacheWriteTokens: number
  }
}) {
  const examStudentIdOf = (answerNumber: number) => {
    const examStudentId = input.examStudentIdByNumber.get(answerNumber)
    if (!examStudentId)
      throw new Error(`番号 ${answerNumber} の答案がありません`)
    return examStudentId
  }
  const existingCount = await prisma.aiGradingConfirmation.count({
    where: { questionId: input.questionId },
  })
  await prisma.$transaction(async (tx) => {
    for (const judgment of input.judgments) {
      await tx.aiGradingJudgment.create({
        data: {
          questionId: input.questionId,
          requestId: input.requestId,
          examStudentId: examStudentIdOf(judgment.answerNumber),
          reading: judgment.reading,
          reason: judgment.reason,
          provisional: judgment.provisional,
          ...verdictColumns(judgment),
        },
      })
    }
    for (const [index, confirmation] of input.confirmations.entries()) {
      await tx.aiGradingConfirmation.create({
        data: {
          questionId: input.questionId,
          requestId: input.requestId,
          title: confirmation.title,
          questionText: confirmation.questionText,
          blocking: confirmation.blocking,
          sortOrder: existingCount + index,
          options: {
            create: confirmation.options.map((option, optionIndex) => ({
              label: option.label,
              description: option.description,
              recommended: option.recommended,
              setStatus: option.status,
              setScore: toDecimal(option.partialScore),
              setScaleLevelId: option.scaleLevelId,
              sortOrder: optionIndex,
            })),
          },
          members: {
            create: confirmation.answerNumbers.map((answerNumber) => ({
              examStudentId: examStudentIdOf(answerNumber),
            })),
          },
        },
      })
    }
    for (const [
      sortOrder,
      answerNumber,
    ] of input.shownAnswerNumbers.entries()) {
      await tx.aiGradingReplyAnswer.create({
        data: {
          requestId: input.requestId,
          examStudentId: examStudentIdOf(answerNumber),
          sortOrder,
        },
      })
    }
    if (input.methodSuggestion) {
      await tx.aiGradingQuestion.updateMany({
        where: { id: input.questionId, suggestedScoringMethod: "" },
        data: {
          suggestedScoringMethod: input.methodSuggestion.method,
          suggestionReason: input.methodSuggestion.reason,
        },
      })
    }
    await tx.aiGradingRequest.update({
      where: { id: input.requestId },
      data: {
        status: "ended",
        endedAt: new Date(),
        errorMessage: "",
        replyText: input.replyText,
        ...input.usage,
      },
    })
  })
}

// ── 確認への答えと反映（先生の操作） ──────────────────────────────

/** 確認を、持ち主を確かめて読む */
async function requireOwnConfirmation(confirmationId: string, userId: string) {
  const confirmation = await prisma.aiGradingConfirmation.findUnique({
    where: { id: confirmationId },
    include: {
      options: true,
      members: true,
      question: { include: { session: true } },
    },
  })
  if (!confirmation || confirmation.question.session.userId !== userId) {
    throw new Error("確認が見つかりません")
  }
  return confirmation
}

/** 確認に選択肢で答える（答え直してよい） */
export async function chooseAiGradingConfirmationOption(
  input: { confirmationId: string; optionId: string },
  userId: string
) {
  const confirmation = await requireOwnConfirmation(
    input.confirmationId,
    userId
  )
  if (!confirmation.options.some((option) => option.id === input.optionId)) {
    throw new Error("選択肢が見つかりません")
  }
  await prisma.$transaction([
    prisma.aiGradingConfirmationOption.updateMany({
      where: { confirmationId: input.confirmationId },
      data: { chosen: false },
    }),
    prisma.aiGradingConfirmationOption.update({
      where: { id: input.optionId },
      data: { chosen: true },
    }),
    prisma.aiGradingConfirmation.update({
      where: { id: input.confirmationId },
      data: {
        otherText: "",
        answeredAt: new Date(),
        delegatedAt: null,
        insistedAt: null,
      },
    }),
    // 答えを変えたら、もう一度「AI提案を画面で見る」まで完了しない
    prisma.aiGradingQuestion.update({
      where: { id: confirmation.questionId },
      data: { proposalCompletedAt: null },
    }),
  ])
}

/**
 * 確認に「その他」で答える。答えた行を返す（判断し直しの依頼はジョブが作る）
 */
export async function answerAiGradingConfirmationOther(
  input: { confirmationId: string; otherText: string },
  userId: string
) {
  const otherText = input.otherText.trim()
  if (otherText === "") throw new Error("扱いを書いてください")
  const confirmation = await requireOwnConfirmation(
    input.confirmationId,
    userId
  )
  await prisma.aiGradingConfirmationOption.updateMany({
    where: { confirmationId: input.confirmationId },
    data: { chosen: false },
  })
  await prisma.aiGradingQuestion.update({
    where: { id: confirmation.questionId },
    data: { proposalCompletedAt: null },
  })
  return prisma.aiGradingConfirmation.update({
    where: { id: input.confirmationId },
    data: {
      otherText,
      answeredAt: new Date(),
      delegatedAt: null,
      insistedAt: null,
    },
    include: {
      members: true,
      question: { include: { session: true } },
    },
  })
}

/** 反映した日時を書く（持ち主の設問だけ） */
export async function markAiGradingQuestionAdopted(
  questionId: string,
  userId: string
) {
  const updated = await prisma.aiGradingQuestion.updateMany({
    where: { id: questionId, session: { userId } },
    data: { adoptedAt: new Date() },
  })
  if (updated.count === 0) throw new Error("設問が見つかりません")
}

/**
 * 確認を「AI に任せる」: おすすめの選択肢（無ければ最初の選択肢）で決め、任せた印を付ける
 */
export async function delegateAiGradingConfirmation(
  confirmationId: string,
  userId: string
) {
  const confirmation = await requireOwnConfirmation(confirmationId, userId)
  const option =
    confirmation.options.find((candidate) => candidate.recommended) ??
    [...confirmation.options].sort(
      (left, right) => left.sortOrder - right.sortOrder
    )[0]
  if (!option) throw new Error("選択肢が見つかりません")
  await chooseAiGradingConfirmationOption(
    { confirmationId, optionId: option.id },
    userId
  )
  await prisma.aiGradingConfirmation.update({
    where: { id: confirmationId },
    data: { delegatedAt: new Date(), insistedAt: null },
  })
}

/**
 * 確認に「この論点はこだわる」と答える（答案ごとまで細かく聞かせる）。
 * 選択肢は選ばず、答えた印とこだわる印を付ける（次の回で AI が細かい確認を出す）
 */
export async function insistAiGradingConfirmation(
  confirmationId: string,
  userId: string
) {
  const confirmation = await requireOwnConfirmation(confirmationId, userId)
  await prisma.$transaction([
    prisma.aiGradingConfirmationOption.updateMany({
      where: { confirmationId },
      data: { chosen: false },
    }),
    prisma.aiGradingConfirmation.update({
      where: { id: confirmationId },
      data: {
        otherText: "",
        answeredAt: new Date(),
        insistedAt: new Date(),
        delegatedAt: null,
      },
    }),
    prisma.aiGradingQuestion.update({
      where: { id: confirmation.questionId },
      data: { proposalCompletedAt: null },
    }),
  ])
}

/** 先生が入力欄に書いた発言を残す（設問を名指さなければ回の全設問） */
export async function createAiGradingMessage(
  input: { sessionId: string; questionId: string | null; text: string },
  userId: string
) {
  const text = input.text.trim()
  if (text === "") throw new Error("発言を書いてください")
  const session = await prisma.aiGradingSession.findUnique({
    where: { id: input.sessionId },
    include: { questions: true },
  })
  if (!session || session.userId !== userId) {
    throw new Error("AI採点の回が見つかりません")
  }
  if (
    input.questionId !== null &&
    !session.questions.some((question) => question.id === input.questionId)
  ) {
    throw new Error("設問が見つかりません")
  }
  return prisma.aiGradingMessage.create({
    data: { sessionId: input.sessionId, questionId: input.questionId, text },
  })
}

/**
 * 確認を終えて AI提案を完了する（確認のモーダルの「AI提案を画面で見る」）。
 * 判断を終え、確認に全部答えてある自分の設問だけを完了にする（判断し直しの途中・答えていない確認がある設問は残す）
 */
export async function completeAiGradingProposals(
  questionIds: string[],
  userId: string
) {
  await prisma.aiGradingQuestion.updateMany({
    where: {
      id: { in: questionIds },
      session: { userId },
      status: "judged",
      confirmations: { none: { answeredAt: null } },
    },
    data: { proposalCompletedAt: new Date() },
  })
}

/** 持ち主の設問（反映の検証に使う） */
export async function getOwnAiGradingQuestion(
  questionId: string,
  userId: string
) {
  const question = await prisma.aiGradingQuestion.findUnique({
    where: { id: questionId },
    include: { session: true, confirmations: true },
  })
  if (!question || question.session.userId !== userId) {
    throw new Error("設問が見つかりません")
  }
  return question
}

/** 自分の回を消す（設問・判定・確認も消える。資料の画像のパスを返す） */
export async function deleteAiGradingSession(
  sessionId: string,
  userId: string
) {
  const session = await prisma.aiGradingSession.findUnique({
    where: { id: sessionId },
    include: { materials: true },
  })
  if (!session || session.userId !== userId) {
    throw new Error("AI採点の回が見つかりません")
  }
  await prisma.aiGradingSession.delete({ where: { id: sessionId } })
  return session.materials.map((material) => material.imagePath)
}

/** バッチを回収する依頼（この端末が預けた、処理中のもの） */
export async function listAiGradingRequestsToCollect(clientId: string) {
  return prisma.aiGradingRequest.findMany({
    where: {
      submittedClientId: clientId,
      status: "in_progress",
      externalBatchId: { not: null },
    },
    include: { question: { include: { session: true } } },
  })
}

/**
 * すべての試験の、その教員の AI採点の依頼（回の事業者・モデル・送り方と、試験付き）。
 * 使用トークンの集計に使う（足し算と金額は画面が求める）
 */
export async function listAiGradingUsage(userId: string) {
  return prisma.aiGradingRequest.findMany({
    where: { question: { session: { userId } } },
    include: {
      question: {
        include: {
          cropRegion: true,
          session: { include: { exam: true } },
        },
      },
    },
    orderBy: { createdAt: "asc" },
  })
}

/** 自分の設問の、採点方式の変更の提案を閉じる */
export async function dismissAiGradingMethodSuggestion(
  questionId: string,
  userId: string
) {
  const updated = await prisma.aiGradingQuestion.updateMany({
    where: { id: questionId, session: { userId } },
    data: { suggestionDismissedAt: new Date() },
  })
  if (updated.count === 0) throw new Error("設問が見つかりません")
}
