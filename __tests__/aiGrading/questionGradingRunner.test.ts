/**
 * AI採点の実行（設問1問分を一度に送る）を、偽の事業者でテスト DB に対して走らせる。
 *
 * - 番号付きの一覧画像を送り、返った判定と確認を受験者へ戻して書く
 * - 確認の「その他」で、確認に出した答案だけを判断し直させる
 * - 形の合わない答えは依頼と設問を失敗にする
 * - バッチは預けて、回収で書く
 * - 反映は自分の採点として書く
 *
 * 外部へは何も送らない。答案画像は合成した PNG。
 */

import * as fs from "fs"
import * as path from "path"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

const TEST_DB_PATH = path.resolve(__dirname, "../../data/test-database.db")

vi.mock("../../electron-src/lib/prisma/client", async () => {
  const { getTestPrismaClient } = await import("../helpers/testPrismaClient")
  return {
    default: getTestPrismaClient(),
    getPrismaClient: () => getTestPrismaClient(),
  }
})

import { createAiGradingBatchCollector } from "@/electron-src/lib/aiGrading/aiGradingBatchCollector"
import type { GradingRequest } from "@/electron-src/lib/aiGrading/providers/types"
import { createQuestionGradingRunner } from "@/electron-src/lib/aiGrading/questionGradingRunner"
import { writeAiQuestioningScores } from "@/electron-src/lib/prisma/aiGradingScoreWrite"
import {
  chooseAiGradingConfirmationOption,
  completeAiGradingProposals,
} from "@/electron-src/lib/prisma/aiGradingSession"
import type { AiGradingProgress } from "@/types/aiGrading.types"

import {
  cleanupTestDatabase,
  createPrismaClientForPath,
  disconnectTestPrisma,
} from "../helpers/testPrismaClient"
import {
  completedResponse,
  createAiGradingFixture,
  createFakeProvider,
  createJobDependencies,
} from "./helpers/aiGradingFixture"

const testPrisma = createPrismaClientForPath(TEST_DB_PATH)

let fixture: Awaited<ReturnType<typeof createAiGradingFixture>>
const dataDirectories: string[] = []

beforeEach(async () => {
  await cleanupTestDatabase()
  fixture = await createAiGradingFixture(testPrisma, { studentCount: 3 })
  dataDirectories.push(fixture.dataDirectory)
})

afterAll(async () => {
  dataDirectories.forEach((dataDirectory) =>
    fs.rmSync(dataDirectory, { recursive: true, force: true })
  )
  await disconnectTestPrisma()
  await testPrisma.$disconnect()
})

/** 依頼の最後の文から、送った番号を読む（「番号 1・2・3」） */
function answerNumbersOf(request: GradingRequest): number[] {
  const texts = request.variableParts.flatMap((part) =>
    part.kind === "text" ? [part.text] : []
  )
  const match = /番号 ([0-9・]+)）/.exec(texts.join("\n"))
  return match ? match[1].split("・").map(Number) : []
}

/** 全員を正答にし、番号1を確認に出す答え */
function judgeAllCorrectWithConfirmation(request: GradingRequest) {
  const numbers = answerNumbersOf(request)
  return completedResponse({
    judgments: numbers.map((answer) => ({
      answer,
      reading: "x = 2, 3",
      status: "correct",
      score: null,
      scaleLevelId: null,
      reason: "模範解答と同じ答え。",
    })),
    confirmations: [
      {
        title: "書き直した答案",
        question: "この1件はどう扱いますか。",
        answers: [numbers[0]],
        options: [
          {
            label: "最後の答えで正答にする",
            description: "最後に書いた答えを正答と判定します。",
            recommended: true,
            status: "correct",
            score: null,
            scaleLevelId: null,
          },
          {
            label: "部分点にする",
            description: "2点と判定します。",
            recommended: false,
            status: "partial",
            score: 2,
            scaleLevelId: null,
          },
        ],
      },
    ],
  })
}

const startInput = () => ({
  examId: fixture.exam.exam.id,
  cropRegionIds: [fixture.cropRegion.id],
  materialImagePaths: [],
  notes: "途中式も見てください。",
  policyText: "- 何か書き込みがあれば誤答にする",
  includeScored: false,
  allowMethodSuggestion: true,
  partialScoreSteps: {},
  provider: "anthropic" as const,
  model: "test-model",
  effort: "medium" as const,
  mode: "realtime" as const,
})

async function waitForQuestionStatus(status: string) {
  await vi.waitFor(
    async () => {
      const question = await testPrisma.aiGradingQuestion.findFirstOrThrow()
      expect(question.status).toBe(status)
    },
    { timeout: 10_000, interval: 50 }
  )
}

describe("その場の AI採点", () => {
  it("設問1問分を一度に送り、判定と確認を受験者へ戻して書く", async () => {
    const fake = createFakeProvider({
      respond: async (request) => judgeAllCorrectWithConfirmation(request),
    })
    const runner = createQuestionGradingRunner(
      createJobDependencies({
        provider: fake.provider,
        dataDirectory: fixture.dataDirectory,
      })
    )

    await runner.start(startInput(), fixture.exam.user.id)
    await waitForQuestionStatus("judged")

    // 依頼は1回。指示・方針・注意は固定の部分、答案は一覧画像と番号の文
    expect(fake.requests).toHaveLength(1)
    const [request] = fake.requests
    const fixedText = request.fixedParts
      .flatMap((part) => (part.kind === "text" ? [part.text] : []))
      .join("\n")
    expect(fixedText).toContain("何か書き込みがあれば誤答にする")
    expect(fixedText).toContain("途中式も見てください。")
    expect(answerNumbersOf(request)).toEqual([1, 2, 3])
    expect(request.variableParts.some((part) => part.kind === "image")).toBe(
      true
    )

    const judgments = await testPrisma.aiGradingJudgment.findMany()
    expect(judgments).toHaveLength(3)
    expect(
      new Set(judgments.map((judgment) => judgment.examStudentId)).size
    ).toBe(3)
    const confirmation =
      await testPrisma.aiGradingConfirmation.findFirstOrThrow({
        include: { options: true, members: true },
      })
    expect(confirmation.members).toHaveLength(1)
    expect(confirmation.options.map((option) => option.label)).toEqual([
      "最後の答えで正答にする",
      "部分点にする",
    ])
    const requestRow = await testPrisma.aiGradingRequest.findFirstOrThrow()
    expect(requestRow.status).toBe("ended")
    expect(requestRow.inputTokens).toBe(1000)
  })

  it("確認に選択肢で答えると、その選択肢が選ばれた印になる", async () => {
    const fake = createFakeProvider({
      respond: async (request) => judgeAllCorrectWithConfirmation(request),
    })
    const runner = createQuestionGradingRunner(
      createJobDependencies({
        provider: fake.provider,
        dataDirectory: fixture.dataDirectory,
      })
    )
    await runner.start(startInput(), fixture.exam.user.id)
    await waitForQuestionStatus("judged")
    const confirmation =
      await testPrisma.aiGradingConfirmation.findFirstOrThrow({
        include: { options: { orderBy: { sortOrder: "asc" } } },
      })

    await chooseAiGradingConfirmationOption(
      { confirmationId: confirmation.id, optionId: confirmation.options[1].id },
      fixture.exam.user.id
    )

    const options = await testPrisma.aiGradingConfirmationOption.findMany({
      orderBy: { sortOrder: "asc" },
    })
    expect(options.map((option) => option.chosen)).toEqual([false, true])
    const answered = await testPrisma.aiGradingConfirmation.findFirstOrThrow()
    expect(answered.answeredAt).not.toBeNull()

    // 答えただけでは完了しない。「AI提案を画面で見る」で完了し、答えを変えると完了が外れる
    const completedAtOf = async () =>
      (await testPrisma.aiGradingQuestion.findFirstOrThrow())
        .proposalCompletedAt
    expect(await completedAtOf()).toBeNull()
    const question = await testPrisma.aiGradingQuestion.findFirstOrThrow()
    await completeAiGradingProposals([question.id], fixture.exam.user.id)
    expect(await completedAtOf()).not.toBeNull()
    await chooseAiGradingConfirmationOption(
      { confirmationId: confirmation.id, optionId: confirmation.options[0].id },
      fixture.exam.user.id
    )
    expect(await completedAtOf()).toBeNull()
  })

  it("答えていない確認がある設問は完了しない", async () => {
    const fake = createFakeProvider({
      respond: async (request) => judgeAllCorrectWithConfirmation(request),
    })
    const runner = createQuestionGradingRunner(
      createJobDependencies({
        provider: fake.provider,
        dataDirectory: fixture.dataDirectory,
      })
    )
    await runner.start(startInput(), fixture.exam.user.id)
    await waitForQuestionStatus("judged")
    const question = await testPrisma.aiGradingQuestion.findFirstOrThrow()
    await completeAiGradingProposals([question.id], fixture.exam.user.id)
    expect(
      (await testPrisma.aiGradingQuestion.findFirstOrThrow())
        .proposalCompletedAt
    ).toBeNull()
  })

  it("届いている途中の返事は、判定の数が増えたときだけ画面へ知らせる（DB は変えない）", async () => {
    const progress: AiGradingProgress[] = []
    const fake = createFakeProvider({
      respond: async (request, onStream) => {
        onStream?.({ phase: "thinking" })
        onStream?.({ phase: "thinking" })
        onStream?.({
          phase: "writing",
          textSnapshot: '{"judgments":[{"answer":1',
        })
        onStream?.({
          phase: "writing",
          textSnapshot: '{"judgments":[{"answer":1,"rea',
        })
        onStream?.({
          phase: "writing",
          textSnapshot: '{"judgments":[{"answer":1},{"answer": 2',
        })
        return judgeAllCorrectWithConfirmation(request)
      },
    })
    const runner = createQuestionGradingRunner(
      createJobDependencies({
        provider: fake.provider,
        dataDirectory: fixture.dataDirectory,
        progress,
      })
    )
    await runner.start(startInput(), fixture.exam.user.id)
    await waitForQuestionStatus("judged")
    const streamed = progress.flatMap((item) =>
      item.stream ? [item.stream] : []
    )
    expect(
      streamed.map((stream) => [stream.phase, stream.judgedCount])
    ).toEqual([
      ["thinking", 0],
      ["writing", 1],
      ["writing", 2],
    ])
    const request = await testPrisma.aiGradingRequest.findFirstOrThrow()
    expect(streamed.every((stream) => stream.requestId === request.id)).toBe(
      true
    )
  })

  it("確認の「その他」で、確認に出した答案だけを先生の答えに従って判断し直させる", async () => {
    let call = 0
    const fake = createFakeProvider({
      respond: async (request) => {
        call += 1
        if (call === 1) return judgeAllCorrectWithConfirmation(request)
        return completedResponse({
          judgments: answerNumbersOf(request).map((answer) => ({
            answer,
            reading: "x = 2",
            status: "incorrect",
            score: null,
            scaleLevelId: null,
            reason: "解が片方しかない。",
          })),
          confirmations: [],
        })
      },
    })
    const runner = createQuestionGradingRunner(
      createJobDependencies({
        provider: fake.provider,
        dataDirectory: fixture.dataDirectory,
      })
    )
    await runner.start(startInput(), fixture.exam.user.id)
    await waitForQuestionStatus("judged")
    const confirmation =
      await testPrisma.aiGradingConfirmation.findFirstOrThrow()

    await runner.answerOther(
      { confirmationId: confirmation.id, otherText: "解が片方なら誤答" },
      fixture.exam.user.id
    )
    await vi.waitFor(
      async () => {
        const requests = await testPrisma.aiGradingRequest.findMany({
          where: { kind: "rejudge" },
        })
        expect(requests.map((request) => request.status)).toEqual(["ended"])
      },
      { timeout: 10_000, interval: 50 }
    )
    await waitForQuestionStatus("judged")

    expect(fake.requests).toHaveLength(2)
    expect(answerNumbersOf(fake.requests[1])).toEqual([1])
    const rejudgeText = fake.requests[1].variableParts
      .flatMap((part) => (part.kind === "text" ? [part.text] : []))
      .join("\n")
    expect(rejudgeText).toContain("解が片方なら誤答")
    const judgments = await testPrisma.aiGradingJudgment.findMany()
    expect(judgments).toHaveLength(4)
  })

  it("番号のそろわない答えは、依頼と設問を失敗にする", async () => {
    const fake = createFakeProvider({
      respond: async () =>
        completedResponse({
          judgments: [
            {
              answer: 1,
              reading: "",
              status: "correct",
              score: null,
              scaleLevelId: null,
              reason: "",
            },
          ],
          confirmations: [],
        }),
    })
    const runner = createQuestionGradingRunner(
      createJobDependencies({
        provider: fake.provider,
        dataDirectory: fixture.dataDirectory,
      })
    )
    await runner.start(startInput(), fixture.exam.user.id)
    await waitForQuestionStatus("failed")

    const question = await testPrisma.aiGradingQuestion.findFirstOrThrow()
    expect(question.errorMessage).toContain("判定が無い番号があります")
    expect(await testPrisma.aiGradingJudgment.count()).toBe(0)
  })

  it("自分が採点済みの答案は送らない（含めると選べば送る）", async () => {
    const [firstAnswer] = fixture.exam.studentAnswerImages
    await writeAiQuestioningScores(
      {
        cropRegionId: fixture.cropRegion.id,
        scores: [
          {
            examStudentId: firstAnswer.examStudentId,
            status: "correct",
            partialScore: null,
            scaleLevelId: null,
          },
        ],
      },
      fixture.exam.user.id
    )
    const fake = createFakeProvider({
      respond: async (request) =>
        completedResponse({
          judgments: answerNumbersOf(request).map((answer) => ({
            answer,
            reading: "",
            status: "incorrect",
            score: null,
            scaleLevelId: null,
            reason: "",
          })),
          confirmations: [],
        }),
    })
    const runner = createQuestionGradingRunner(
      createJobDependencies({
        provider: fake.provider,
        dataDirectory: fixture.dataDirectory,
      })
    )
    await runner.start(startInput(), fixture.exam.user.id)
    await waitForQuestionStatus("judged")

    const sent = await testPrisma.aiGradingRequestAnswer.findMany()
    expect(sent).toHaveLength(2)
    expect(
      sent.some((answer) => answer.examStudentId === firstAnswer.examStudentId)
    ).toBe(false)
  })
})

describe("バッチの AI採点", () => {
  it("預けた依頼を回収で書く", async () => {
    let submitted: GradingRequest[] = []
    const fake = createFakeProvider({
      respond: async () => {
        throw new Error("その場では送らない")
      },
      batchResults: () =>
        submitted.map((request) => ({
          customId: request.customId,
          response: judgeAllCorrectWithConfirmation(request),
        })),
    })
    const dependencies = createJobDependencies({
      provider: fake.provider,
      dataDirectory: fixture.dataDirectory,
    })
    const runner = createQuestionGradingRunner(dependencies)
    const collector = createAiGradingBatchCollector(dependencies, runner)

    await runner.start({ ...startInput(), mode: "batch" }, fixture.exam.user.id)
    await vi.waitFor(
      async () => {
        const request = await testPrisma.aiGradingRequest.findFirstOrThrow()
        expect(request.status).toBe("in_progress")
      },
      { timeout: 10_000, interval: 50 }
    )
    submitted = fake.submittedBatches.flat()
    await collector.pollOnce()

    await waitForQuestionStatus("judged")
    expect(await testPrisma.aiGradingJudgment.count()).toBe(3)
  })
})
