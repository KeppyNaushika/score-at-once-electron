/**
 * 事業者へ送る依頼の部品（画像の片・出力スキーマ）。Electron に依存しない。
 */

import type { GradingJsonSchema } from "@/lib/shared/aiGrading/gradingSchema"

import type { JsonObject, PromptPart } from "./providers/types"

/** データディレクトリからの相対パスを絶対パスにする口（テストでは一時ディレクトリへ） */
export type ResolveDataPath = (relativePath: string) => string

/** PNG・JPEG のバイト列を、送る画像の片にする */
export function toImagePart(
  bytes: Buffer,
  mediaType: "image/png" | "image/jpeg" = "image/png"
): PromptPart {
  return { kind: "image", mediaType, base64Data: bytes.toString("base64") }
}

/** 共通の書き方の JSON Schema を、事業者へ渡す JSON の値に写す（型を合わせるだけ） */
export function toJsonSchemaObject(schema: GradingJsonSchema): JsonObject {
  const schemaObject: JsonObject = {
    type: typeof schema.type === "string" ? schema.type : [...schema.type],
  }
  if (schema.description !== undefined) {
    schemaObject.description = schema.description
  }
  if (schema.enum) schemaObject.enum = [...schema.enum]
  if (schema.properties) {
    schemaObject.properties = Object.fromEntries(
      Object.entries(schema.properties).map(([propertyName, property]) => [
        propertyName,
        toJsonSchemaObject(property),
      ])
    )
  }
  if (schema.required) schemaObject.required = [...schema.required]
  if (schema.additionalProperties === false) {
    schemaObject.additionalProperties = false
  }
  if (schema.items) schemaObject.items = toJsonSchemaObject(schema.items)
  return schemaObject
}
