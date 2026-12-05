import Anthropic from "@anthropic-ai/sdk"
import OpenAI from "openai"

import { createAnthropicProvider } from "./anthropicProvider"
import { createOpenAiProvider } from "./openaiProvider"
import { GradingProviderError } from "./providerShared"
import type {
  GradingProvider,
  GradingProviderId,
  ProviderFetch,
  ProviderModelInfo,
} from "./types"

/**
 * 事業者へ送るときの資格情報。保存した API キーか、ant CLI のサインイン（Anthropic だけ。
 * キーを渡さずに作ると、SDK がこのPCのサインインを読む）
 */
export type ProviderAuth =
  { kind: "apiKey"; apiKey: string } | { kind: "signIn" }

interface CreateGradingProviderOptions {
  provider: GradingProviderId
  /** 資格情報。復号した API キーは main の中だけで扱い、IPC へ出さない */
  auth: ProviderAuth
  /** 接続先を変えるとき（OpenAI 互換の接続先など）。省略すると事業者の既定 */
  baseUrl?: string
  /** 学校のプロキシに従わせるための fetch（main では Electron の net.fetch を包んで渡す） */
  fetch?: ProviderFetch
  /**
   * 取得しておいたその事業者のモデルの一覧。Anthropic では adaptive thinking を送るかの
   * 判断に使う（無ければ許可リストで決める）
   */
  catalogModels?: readonly ProviderModelInfo[]
}

/**
 * 事業者の実装を作る。
 *
 * SDK の再試行（429・5xx を既定で2回）はそのまま使う。
 *
 * @throws {GradingProviderError} API キーが空のとき・サインインを使えない事業者のとき（kind: authentication）
 */
export function createGradingProvider(
  options: CreateGradingProviderOptions
): GradingProvider {
  if (options.auth.kind === "signIn") {
    if (options.provider !== "anthropic") {
      throw new GradingProviderError(
        "authentication",
        "この事業者は ant CLI のサインインでは使えません"
      )
    }
    // キーもトークンも null にすると、環境変数を読まずに SDK がこのPCのサインインを使う
    return createAnthropicProvider(
      new Anthropic({
        apiKey: null,
        authToken: null,
        baseURL: options.baseUrl,
        fetch: options.fetch,
      }),
      { catalogModels: options.catalogModels }
    )
  }
  const apiKey = options.auth.apiKey.trim()
  if (apiKey === "") {
    throw new GradingProviderError("authentication", "API キーがありません")
  }
  switch (options.provider) {
    case "anthropic":
      return createAnthropicProvider(
        new Anthropic({
          apiKey,
          baseURL: options.baseUrl,
          fetch: options.fetch,
        }),
        { catalogModels: options.catalogModels }
      )
    case "openai":
      return createOpenAiProvider(
        new OpenAI({
          apiKey,
          baseURL: options.baseUrl,
          fetch: options.fetch,
        })
      )
  }
}
