/**
 * AI採点のテスト用の土台。試験・設問・答案画像（合成した PNG）を用意し、偽の事業者を
 * つないだジョブの依存を返す。
 *
 * 画像は一時ディレクトリに合成する（実データは使わない）。
 */

import type { PrismaClient } from "@prisma/client"
import * as fs from "fs"
import * as os from "os"
import * as path from "path"
import sharp from "sharp"

import type { AiGradingJobDependencies } from "@/electron-src/lib/aiGrading/jobDependencies"
import { ZERO_USAGE } from "@/electron-src/lib/aiGrading/providers/providerShared"
import type {
  GradingProvider,
  GradingRequest,
  JsonValue,
  ProviderBatchResult,
  ProviderBatchStatus,
  ProviderGradingResponse,
  ProviderStreamSnapshot,
} from "@/electron-src/lib/aiGrading/providers/types"
import type { AiMemoryUpdateMode } from "@/lib/shared/aiGrading/memoryUpdate"
import type { AiGradingProgress } from "@/types/aiGrading.types"

import { createFullTestExam } from "../../helpers/testExamBuilder"

/** 合成する答案画像の大きさ（画素） */
const PAGE_WIDTH = 400
const PAGE_HEIGHT = 560

/** 設問の矩形（用紙比） */
const TEST_REGION = { x: 0.1, y: 0.1, width: 0.5, height: 0.2 }

/** 解答欄の中に黒い四角（手書きの代わり）を置いたページ画像を作る */
async function writePageImage(absolutePath: string): Promise<void> {
  fs.mkdirSync(path.dirname(absolutePath), { recursive: true })
  const ink = await sharp({
    create: {
      width: 60,
      height: 20,
      channels: 3,
      background: { r: 0, g: 0, b: 0 },
    },
  })
    .png()
    .toBuffer()
  await sharp({
    create: {
      width: PAGE_WIDTH,
      height: PAGE_HEIGHT,
      channels: 3,
      background: { r: 255, g: 255, b: 255 },
    },
  })
    .composite([
      {
        input: ink,
        left: Math.round(PAGE_WIDTH * 0.2),
        top: Math.round(PAGE_HEIGHT * 0.15),
      },
    ])
    .png()
    .toFile(absolutePath)
}

/** 試験1つ（1ページ・1設問・配点5・受験者 studentCount 人）と、答案画像・模範解答の画像 */
export async function createAiGradingFixture(
  testPrisma: PrismaClient,
  options: { studentCount?: number } = {}
) {
  const dataDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "ai-grading-"))
  const exam = await createFullTestExam(testPrisma, {
    pageCount: 1,
    cropRegionsPerPage: 1,
    studentCount: options.studentCount ?? 3,
    includeScores: false,
    includeStudentAnswerImages: true,
  })
  const cropRegion = await testPrisma.cropRegion.update({
    where: { id: exam.cropRegions[0].id },
    data: { ...TEST_REGION, points: 5, scoringMethod: "points" },
  })
  const examPage = await testPrisma.examPage.findUniqueOrThrow({
    where: { id: cropRegion.examPageId },
  })
  if (examPage.imagePath) {
    await writePageImage(path.join(dataDirectory, examPage.imagePath))
  }
  for (const studentAnswerImage of exam.studentAnswerImages) {
    await writePageImage(path.join(dataDirectory, studentAnswerImage.imagePath))
  }
  return { exam, cropRegion, dataDirectory }
}

/** 応答が届いた形にする */
export function completedResponse(
  parsedJson: JsonValue
): ProviderGradingResponse {
  return {
    parsedJson,
    rawText: JSON.stringify(parsedJson),
    usage: { ...ZERO_USAGE, inputTokens: 1000, outputTokens: 200 },
    stop: "completed",
    errorMessage: "",
    errorKind: null,
  }
}

/** 偽の事業者。呼ばれた依頼を記録し、応答は渡した関数が決める */
export function createFakeProvider(options: {
  respond: (
    request: GradingRequest,
    onStream?: (stream: ProviderStreamSnapshot) => void
  ) => Promise<ProviderGradingResponse>
  batchStatus?: () => ProviderBatchStatus
  batchResults?: () => ProviderBatchResult[]
}) {
  const requests: GradingRequest[] = []
  const submittedBatches: GradingRequest[][] = []
  const provider: GradingProvider = {
    id: "anthropic",
    capabilities: {
      batch: true,
      promptCache: "explicit",
      structuredOutput: "json_schema",
    },
    async grade(request, _signal, onStream) {
      requests.push(request)
      return options.respond(request, onStream)
    },
    async submitBatch(batchRequests) {
      submittedBatches.push(batchRequests)
      return { externalBatchId: `batch-${submittedBatches.length}` }
    },
    async getBatchStatus() {
      return options.batchStatus?.() ?? "ended"
    },
    async *readBatchResults() {
      for (const result of options.batchResults?.() ?? []) yield result
    },
    async cancelBatch() {},
    async testConnection() {},
    async listModels() {
      return []
    },
  }
  return { provider, requests, submittedBatches }
}

/** 偽の事業者をつないだジョブの依存 */
export function createJobDependencies(input: {
  provider: GradingProvider
  dataDirectory: string
  progress?: AiGradingProgress[]
  memoryUpdateMode?: AiMemoryUpdateMode
}): AiGradingJobDependencies {
  return {
    resolveProvider: async () => input.provider,
    resolveDataPath: (relativePath) =>
      path.join(input.dataDirectory, ...relativePath.split("/")),
    getClientId: () => "test-client",
    getConcurrency: () => 2,
    getMemoryUpdateMode: () => input.memoryUpdateMode ?? "off",
    notifyProgress: (progress) => input.progress?.push(progress),
  }
}
