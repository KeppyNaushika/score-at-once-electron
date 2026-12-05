/**
 * 事業者へ送るときの資格情報を決める（docs/vlm-grading-design.md §10-2）。
 *
 * - 今の同意が無ければ使わない（サインインがあっても送らない）
 * - Anthropic は、このPCに ant CLI のサインインがあればそれを使う（Anthropic が自分のPCでの
 *   使い方として勧めている形。保存したキーが失効していても、サインインで送れる）
 * - それ以外は、保存した API キー
 */

import { hasAnthropicSignIn } from "./anthropicSignIn"
import type { createProviderCredentialStore } from "./providerCredentialStore"
import type { ProviderAuth } from "./providers/createGradingProvider"
import type { GradingProviderId } from "./providers/types"

type AuthStore = Pick<
  ReturnType<typeof createProviderCredentialStore>,
  "getProviderStatus" | "readApiKeyForMainProcessOnly"
>

/**
 * 資格情報。同意が無い・キーもサインインも無ければ null。
 *
 * @throws {ProviderCredentialError} 保存したキーを復号できないとき
 */
export async function resolveProviderAuth(
  provider: GradingProviderId,
  store: AuthStore,
  hasSignIn: () => Promise<boolean> = hasAnthropicSignIn
): Promise<ProviderAuth | null> {
  if (store.getProviderStatus(provider).consent === null) return null
  if (provider === "anthropic" && (await hasSignIn())) {
    return { kind: "signIn" }
  }
  const apiKey = store.readApiKeyForMainProcessOnly(provider)
  return apiKey === null ? null : { kind: "apiKey", apiKey }
}
