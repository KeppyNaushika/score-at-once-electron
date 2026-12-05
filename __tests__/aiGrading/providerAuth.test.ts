/**
 * 事業者へ送るときの資格情報の決め方（`providerAuth.ts`）
 *
 * - 同意が無ければ、キーもサインインも使わない
 * - Anthropic は、このPCに ant CLI のサインインがあれば保存したキーより先に使う
 * - サインインが無ければ保存したキー。OpenAI はサインインを見ない
 */

import { describe, expect, it } from "vitest"

import { resolveProviderAuth } from "@/electron-src/lib/aiGrading/providerAuth"
import type { ProviderStatus } from "@/electron-src/lib/aiGrading/providerCredentialStore"
import type { GradingProviderId } from "@/electron-src/lib/aiGrading/providers/types"

const CONSENT = {
  userId: "user-1",
  consentVersion: "v",
  consentedAt: "2026-12-01T00:00:00.000Z",
}

function storeOf(options: { consent: boolean; apiKey: string | null }) {
  return {
    getProviderStatus: (provider: GradingProviderId): ProviderStatus => ({
      provider,
      hasApiKey: options.apiKey !== null,
      hasSignIn: false,
      isEncryptionAvailable: true,
      consent: options.consent ? CONSENT : null,
    }),
    readApiKeyForMainProcessOnly: () =>
      options.consent ? options.apiKey : null,
  }
}

const signedIn = async () => true
const signedOut = async () => false

describe("資格情報の決め方", () => {
  it("同意が無ければ、サインインがあっても使わない", async () => {
    expect(
      await resolveProviderAuth(
        "anthropic",
        storeOf({ consent: false, apiKey: "sk-test" }),
        signedIn
      )
    ).toBeNull()
  })

  it("Anthropic はサインインを保存したキーより先に使う", async () => {
    expect(
      await resolveProviderAuth(
        "anthropic",
        storeOf({ consent: true, apiKey: "sk-test" }),
        signedIn
      )
    ).toEqual({ kind: "signIn" })
  })

  it("サインインが無ければ保存したキー、どちらも無ければ null", async () => {
    expect(
      await resolveProviderAuth(
        "anthropic",
        storeOf({ consent: true, apiKey: "sk-test" }),
        signedOut
      )
    ).toEqual({ kind: "apiKey", apiKey: "sk-test" })
    expect(
      await resolveProviderAuth(
        "anthropic",
        storeOf({ consent: true, apiKey: null }),
        signedOut
      )
    ).toBeNull()
  })

  it("OpenAI はサインインを見ない", async () => {
    expect(
      await resolveProviderAuth(
        "openai",
        storeOf({ consent: true, apiKey: null }),
        signedIn
      )
    ).toBeNull()
  })
})
