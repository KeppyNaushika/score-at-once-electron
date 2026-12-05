/**
 * ant CLI のサインイン（`ant auth login`）を使うための判定（docs/vlm-grading-design.md §10-2）。
 *
 * Anthropic は、自分のPCで動かすなら API キーではなく ant CLI でのサインインを勧めている。
 * サインインすると、短期のトークンがこのPCの設定のフォルダ（`~/.config/anthropic/` など）に置かれ、
 * SDK はキーを渡さなければそれを読んで使う。トークンの中身はアプリでは読まず、SDK に任せる。
 */

import { loadCredentials } from "@anthropic-ai/sdk/core/credentials"

/** このPCで ant CLI のサインインがあるか（今のプロファイルの資格情報のファイルがあるか） */
export async function hasAnthropicSignIn(): Promise<boolean> {
  try {
    return (await loadCredentials()) !== null
  } catch {
    return false
  }
}
