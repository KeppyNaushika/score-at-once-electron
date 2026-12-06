/**
 * AI採点のジョブへ、Electron の本物をつなぐ（アプリの main だけが使う）。
 *
 * - 事業者への通信は Electron の `net.fetch` を通す（学校のプロキシ・OS の設定に従わせる）
 * - API キーは保存の口（`providerCredentialStore.ts`）から main の中でだけ復号する
 * - 進み具合は全ウィンドウへ `aiGrading:progress` で押し出す（OMR と同じ形）
 * - バッチを回収する端末の目印は、同期の clientId
 *
 * ジョブ本体（`questionGradingRunner.ts` 等）は Electron に触れないので、テストは偽の事業者を
 * つないで走らせる。
 */

import { BrowserWindow, net } from "electron"

import type { AiGradingProgress } from "@/types/aiGrading.types"

import { getAbsolutePathFromSharedFiles } from "../dataManager"
import { loadSyncConfig } from "../sync/syncConfig"
import {
  createAiGradingBatchCollector,
  startAiGradingBatchPolling as startPolling,
} from "./aiGradingBatchCollector"
import type { AiGradingJobDependencies } from "./jobDependencies"
import { resolveProviderAuth } from "./providerAuth"
import { getProviderCredentialStore } from "./providerCredentialStore"
import { createGradingProvider } from "./providers/createGradingProvider"
import type { GradingProviderId, ProviderFetch } from "./providers/types"
import { createQuestionGradingRunner } from "./questionGradingRunner"

/** 進み具合を押し出すチャンネル */
const AI_GRADING_PROGRESS_CHANNEL = "aiGrading:progress"

/** 事業者の SDK へ渡す fetch（`net.fetch` は URL オブジェクトを受けないので文字列にする） */
const electronNetFetch: ProviderFetch = (input, init) =>
  net.fetch(input instanceof URL ? input.href : input, init)

/**
 * 事業者の実装を作る。同意していない・キーもサインインも無いときは投げる。
 * Anthropic は、このPCに ant CLI のサインインがあればそれを使う（`providerAuth.ts`）。
 * **復号したキーはここから外へ出さない**（事業者のクライアントの中にだけ渡る）。
 * 取得しておいたモデルの一覧も渡す（Anthropic が adaptive thinking を送るかの判断に使う）
 */
async function resolveProvider(providerId: GradingProviderId) {
  const store = getProviderCredentialStore()
  const auth = await resolveProviderAuth(providerId, store)
  if (auth === null) {
    throw new Error(
      providerId === "anthropic"
        ? "この事業者には同意していないか、API キーも ant CLI のサインインもありません（「AI採点」の画面の「設定」）"
        : "この事業者には同意していないか、API キーが設定されていません（「AI採点」の画面の「設定」）"
    )
  }
  return createGradingProvider({
    provider: providerId,
    auth,
    fetch: electronNetFetch,
    catalogModels: store.getModelCatalogs()[providerId]?.models ?? [],
  })
}

function notifyProgress(progress: AiGradingProgress): void {
  BrowserWindow.getAllWindows().forEach((window) => {
    window.webContents.send(AI_GRADING_PROGRESS_CHANNEL, progress)
  })
}

/**
 * バッチを回収する端末の目印として、このPCの同期の clientId を読む。
 *
 * clientId は起動時に `prepareStorageAtStartup` がこのPCのものに確定させて保存する
 * （別のPCから data を写したときの振り直しもそこで済む）。ここでは読むだけにし、
 * AI採点の側から同期の設定を書き換えない。
 */
function readClientIdOfThisPc(): string {
  const { clientId } = loadSyncConfig()
  if (clientId === "") {
    throw new Error("このPCの clientId がまだ決まっていません")
  }
  return clientId
}

const dependencies: AiGradingJobDependencies = {
  resolveProvider,
  resolveDataPath: getAbsolutePathFromSharedFiles,
  getClientId: readClientIdOfThisPc,
  getConcurrency: () => getProviderCredentialStore().getSettings().concurrency,
  getMemoryUpdateMode: () =>
    getProviderCredentialStore().getSettings().memoryUpdateMode,
  notifyProgress,
}

let services: {
  runner: ReturnType<typeof createQuestionGradingRunner>
  batchCollector: ReturnType<typeof createAiGradingBatchCollector>
} | null = null

/** アプリで1つだけ使うジョブの口（走っている回の中止の口を持つので1つに限る） */
export function getAiGradingServices() {
  if (!services) {
    const runner = createQuestionGradingRunner(dependencies)
    services = {
      runner,
      batchCollector: createAiGradingBatchCollector(dependencies, runner),
    }
  }
  return { ...services, dependencies }
}

/**
 * 起動時と一定間隔で、この端末が預けたバッチを回収する。
 * 同意してキーを設定した事業者が1つも無い端末では何もしない
 */
export function startAiGradingBatchPolling(): () => void {
  return startPolling(getAiGradingServices().batchCollector, () => {
    try {
      return getProviderCredentialStore()
        .getProviderStatuses()
        .some(
          (providerStatus) =>
            providerStatus.consent !== null &&
            // Anthropic は ant CLI のサインインでも送れる（無ければ回収が失敗して記録されるだけ）
            (providerStatus.hasApiKey ||
              providerStatus.provider === "anthropic")
        )
    } catch {
      return false
    }
  })
}
