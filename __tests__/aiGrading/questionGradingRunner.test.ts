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
import type {
  GradingRequest,
  JsonValue,
} from "@/electron-src/lib/aiGrading/providers/types"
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

/** 依頼の文から、送った番号を読む（「番号 1・2・3」。答案の一覧画像の後ろ、前置きの最後にある） */
function answerNumbersOf(request: GradingRequest): number[] {
  const texts = [...request.fixedParts, ...request.variableParts].flatMap(
    (part) => (part.kind === "text" ? [part.text] : [])
  )
  const match = /番号 ([0-9・]+)）/.exec(texts.join("\n"))
  return match ? match[1].split("・").map(Number) : []
}

/** 全員を正答にし、番号1を確認に出す答え */
function judgeAllCorrectWithConfirmation(
  request: GradingRequest,
  extra: Record<string, JsonValue> = {}
) {
  const numbers = answerNumbersOf(request)
  return completedResponse({
    ...extra,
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
      if (question.status === "failed" && status !== "failed") {
        const requests = await testPrisma.aiGradingRequest.findMany()
        throw new Error(
          `failed: ${question.errorMessage} / ${requests.map((request) => request.errorMessage).join(" | ")}`
        )
      }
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

    // 依頼は1回。指示・方針・注意・答案の一覧画像は前置き（会話の次の回でも読み直すのでキャッシュさせる）
    expect(fake.requests).toHaveLength(1)
    const [request] = fake.requests
    const fixedText = request.fixedParts
      .flatMap((part) => (part.kind === "text" ? [part.text] : []))
      .join("\n")
    expect(fixedText).toContain("何か書き込みがあれば誤答にする")
    expect(fixedText).toContain("途中式も見てください。")
    expect(answerNumbersOf(request)).toEqual([1, 2, 3])
    expect(request.fixedParts.some((part) => part.kind === "image")).toBe(true)
    expect(request.cacheFixedParts).toBe(true)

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

  it("確認に答えると、同じ答案・同じ前置きにこれまでの会話を添えて次の回を送り、変わった判定だけを書く", async () => {
    let call = 0
    const fake = createFakeProvider({
      respond: async (request) => {
        call += 1
        if (call === 1) return judgeAllCorrectWithConfirmation(request)
        return completedResponse({
          message: "番号1を誤答にしました。",
          showAnswers: [1, 99],
          judgments: [
            {
              answer: 1,
              reading: "x = 2",
              status: "incorrect",
              score: null,
              scaleLevelId: null,
              reason: "解が片方しかない。",
              provisional: false,
            },
          ],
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
          where: { kind: "turn" },
        })
        expect(requests.map((request) => request.status)).toEqual(["ended"])
      },
      { timeout: 10_000, interval: 50 }
    )
    await waitForQuestionStatus("judged")

    expect(fake.requests).toHaveLength(2)
    const [first, turn] = fake.requests
    // 同じ答案・同じ番号・同じ前置き（キャッシュが効く）
    expect(answerNumbersOf(turn)).toEqual([1, 2, 3])
    expect(turn.fixedParts).toEqual(first.fixedParts)
    const turnText = turn.variableParts
      .flatMap((part) => (part.kind === "text" ? [part.text] : []))
      .join("\n")
    expect(turnText).toContain("## これまでの会話")
    expect(turnText).toContain(
      "先生の答え（「書き直した答案」へ）: 解が片方なら誤答"
    )
    expect(turnText).toContain("番号 2: 正答")
    const judgments = await testPrisma.aiGradingJudgment.findMany()
    expect(judgments).toHaveLength(4)
    const turnRow = await testPrisma.aiGradingRequest.findFirstOrThrow({
      where: { kind: "turn" },
    })
    expect(turnRow.replyText).toBe("番号1を誤答にしました。")
    // 説明で触れた答案（送っていない番号は落とす）を、受験者へ戻して残す
    const shown = await testPrisma.aiGradingReplyAnswer.findMany({
      where: { requestId: turnRow.id },
    })
    const firstAnswer =
      await testPrisma.aiGradingRequestAnswer.findFirstOrThrow({
        where: { answerNumber: 1, request: { kind: "judge" } },
      })
    expect(shown.map((row) => row.examStudentId)).toEqual([
      firstAnswer.examStudentId,
    ])
  })

  it("確認に選択肢で答えると、選んだ扱いで決まる判定（部分点の点数）を添えて AI に伝える", async () => {
    let call = 0
    const fake = createFakeProvider({
      respond: async (request) => {
        call += 1
        if (call === 1) return judgeAllCorrectWithConfirmation(request)
        return completedResponse({
          message: "変わる判定はありません。",
          showAnswers: [],
          judgments: [],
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
    const partialOption =
      await testPrisma.aiGradingConfirmationOption.findFirstOrThrow({
        where: { label: "部分点にする" },
      })

    await runner.choose(
      {
        confirmationId: partialOption.confirmationId,
        optionId: partialOption.id,
      },
      fixture.exam.user.id
    )
    await vi.waitFor(() => expect(fake.requests).toHaveLength(2), {
      timeout: 10_000,
      interval: 50,
    })

    const turnText = fake.requests[1].variableParts
      .flatMap((part) => (part.kind === "text" ? [part.text] : []))
      .join("\n")
    expect(turnText).toContain(
      "先生の答え（「書き直した答案」へ）: 「部分点にする」（部分点 2点）"
    )
  })

  it("入力欄の発言は、確認が答え待ちでも次の回として送る", async () => {
    let call = 0
    const fake = createFakeProvider({
      respond: async (request) => {
        call += 1
        if (call === 1) return judgeAllCorrectWithConfirmation(request)
        return completedResponse({
          message: "変わる判定はありません。",
          judgments: [],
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
    const { sessionId } = await runner.start(startInput(), fixture.exam.user.id)
    await waitForQuestionStatus("judged")

    await runner.sendMessage(
      { sessionId, questionId: null, text: "誤字は1字まで許す" },
      fixture.exam.user.id
    )
    await vi.waitFor(
      async () => {
        expect(fake.requests).toHaveLength(2)
        const turn = await testPrisma.aiGradingRequest.findFirstOrThrow({
          where: { kind: "turn" },
        })
        expect(turn.status).toBe("ended")
      },
      { timeout: 10_000, interval: 50 }
    )
    const turnText = fake.requests[1].variableParts
      .flatMap((part) => (part.kind === "text" ? [part.text] : []))
      .join("\n")
    expect(turnText).toContain("先生: 誤字は1字まで許す")
    const turn = await testPrisma.aiGradingRequest.findFirstOrThrow({
      where: { kind: "turn" },
    })
    expect(turn.ask).toBe("changes")
  })

  it("一部の答案だけを判定した返事は受け取り、残りは判定待ちにする", async () => {
    const fake = createFakeProvider({
      respond: async () =>
        completedResponse({
          message: "番号1だけ判定しました。",
          judgments: [
            {
              answer: 1,
              reading: "",
              status: "correct",
              score: null,
              scaleLevelId: null,
              reason: "",
              provisional: false,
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
    await waitForQuestionStatus("judged")
    expect(await testPrisma.aiGradingJudgment.count()).toBe(1)
  })

  it("「残りは任せる」は、送った答案すべての判定を頼み、欠けた返事は失敗にする", async () => {
    let call = 0
    const fake = createFakeProvider({
      respond: async () => {
        call += 1
        return completedResponse({
          message: "",
          judgments: [
            {
              answer: 1,
              reading: "",
              status: "correct",
              score: null,
              scaleLevelId: null,
              reason: "",
              provisional: call === 1,
            },
          ],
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
    const { sessionId } = await runner.start(startInput(), fixture.exam.user.id)
    await waitForQuestionStatus("judged")

    await runner.delegateRest(sessionId, fixture.exam.user.id)
    await waitForQuestionStatus("failed")
    const turn = await testPrisma.aiGradingRequest.findFirstOrThrow({
      where: { kind: "turn" },
    })
    expect(turn.ask).toBe("all")
    expect(turn.errorMessage).toContain("判定が無い番号があります")
    const turnText = fake.requests[1].variableParts
      .flatMap((part) => (part.kind === "text" ? [part.text] : []))
      .join("\n")
    expect(turnText).toContain("番号 1〜")
    expect(turnText).toContain("のすべての答案の判定を judgments に返して")
  })

  it("判定も確認も無い返事は失敗にし、「もう一度送る」で同じ番号のまま最初の回の頼みごとで送り直す", async () => {
    let call = 0
    const fake = createFakeProvider({
      respond: async (request) => {
        call += 1
        if (call === 1) {
          return completedResponse({ judgments: [], confirmations: [] })
        }
        return judgeAllCorrectWithConfirmation(request)
      },
    })
    const runner = createQuestionGradingRunner(
      createJobDependencies({
        provider: fake.provider,
        dataDirectory: fixture.dataDirectory,
      })
    )
    await runner.start(startInput(), fixture.exam.user.id)
    await waitForQuestionStatus("failed")
    const failed = await testPrisma.aiGradingQuestion.findFirstOrThrow()
    expect(failed.errorMessage).toContain("判定も確認もありません")

    await runner.retry(failed.id, fixture.exam.user.id)
    await waitForQuestionStatus("judged")
    expect(fake.requests).toHaveLength(2)
    const [first, retried] = fake.requests
    expect(retried.fixedParts).toEqual(first.fixedParts)
    expect(retried.variableParts).toEqual(first.variableParts)
    const retriedRequest = await testPrisma.aiGradingRequest.findFirstOrThrow({
      where: { kind: "turn" },
    })
    expect(retriedRequest.ask).toBe("first")
    expect(await testPrisma.aiGradingJudgment.count()).toBe(3)
  })

  it("採点の AI が memoryNote を書くと、設定が「追加するか聞く」ならメモリの案を残し、メモリはまだ変えない", async () => {
    const fake = createFakeProvider({
      respond: async (request) => {
        if (request.outputSchemaName === "memory_update") {
          return completedResponse({
            reply: "誤字の扱いを足します。",
            changes: [
              { action: "add", number: 0, text: "記述では誤字を1字まで許す" },
            ],
          })
        }
        return judgeAllCorrectWithConfirmation(request, {
          memoryNote: "誤字は1字まで許す",
        })
      },
    })
    const runner = createQuestionGradingRunner(
      createJobDependencies({
        provider: fake.provider,
        dataDirectory: fixture.dataDirectory,
        memoryUpdateMode: "ask",
      })
    )
    await runner.start(startInput(), fixture.exam.user.id)
    await vi.waitFor(
      async () => {
        const update = await testPrisma.aiGradingMemoryUpdate.findFirstOrThrow({
          include: { changes: true },
        })
        expect(update.status).toBe("proposed")
        expect(update.changes.map((change) => change.afterText)).toEqual([
          "記述では誤字を1字まで許す",
        ])
      },
      { timeout: 10_000, interval: 50 }
    )
    expect(await testPrisma.aiGradingPolicy.count()).toBe(0)
    const memoryRequest = fake.requests.find(
      (request) => request.outputSchemaName === "memory_update"
    )
    // メモリの見直しには答案の画像を送らない
    expect(
      [
        ...(memoryRequest?.fixedParts ?? []),
        ...(memoryRequest?.variableParts ?? []),
      ].every((part) => part.kind === "text")
    ).toBe(true)
  })

  it("設定が「提案しない」なら、memoryNote があってもメモリを見直さない", async () => {
    const fake = createFakeProvider({
      respond: async (request) => {
        return judgeAllCorrectWithConfirmation(request, {
          memoryNote: "誤字は1字まで許す",
        })
      },
    })
    const runner = createQuestionGradingRunner(
      createJobDependencies({
        provider: fake.provider,
        dataDirectory: fixture.dataDirectory,
        memoryUpdateMode: "off",
      })
    )
    await runner.start(startInput(), fixture.exam.user.id)
    await waitForQuestionStatus("judged")
    expect(fake.requests).toHaveLength(1)
    expect(await testPrisma.aiGradingMemoryUpdate.count()).toBe(0)
  })

  it("先生がチャットの発言からメモリに追加すると、設定にかかわらずメモリに反映する", async () => {
    const fake = createFakeProvider({
      respond: async (request) =>
        request.outputSchemaName === "memory_update"
          ? completedResponse({
              reply: "足しました。",
              changes: [
                { action: "add", number: 0, text: "記述では誤字を1字まで許す" },
              ],
            })
          : judgeAllCorrectWithConfirmation(request),
    })
    const runner = createQuestionGradingRunner(
      createJobDependencies({
        provider: fake.provider,
        dataDirectory: fixture.dataDirectory,
        memoryUpdateMode: "off",
      })
    )
    const { sessionId } = await runner.start(startInput(), fixture.exam.user.id)
    await waitForQuestionStatus("judged")
    await runner.addToMemory(
      { sessionId, text: "誤字は1字まで許す", questionId: null },
      fixture.exam.user.id
    )
    const policies = await testPrisma.aiGradingPolicy.findMany()
    expect(policies.map((policy) => policy.text)).toEqual([
      "記述では誤字を1字まで許す",
    ])
    const update = await testPrisma.aiGradingMemoryUpdate.findFirstOrThrow({
      include: { changes: true },
    })
    expect(update.status).toBe("applied")
    expect(update.trigger).toBe("teacher")
    expect(update.changes[0].policyId).toBe(policies[0].id)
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
