/**
 * AI採点で VLM に返させる JSON の形（JSON Schema）
 *
 * 全事業者（Anthropic・OpenAI・Gemini・OpenAI 互換）が受け付ける共通の書き方だけを使う
 * （docs/vlm-grading-design.md §6-2）:
 *
 * - 使うのは type・properties・required・additionalProperties・enum・description だけ
 * - `oneOf` / `anyOf` / `minimum` / `maximum` / `pattern` / `format` などは使わない
 *   （事業者によって拒まれるか、黙って無視される）
 * - 全項目を required にし、オブジェクトはすべて `additionalProperties: false`
 * - null は型の union（`["number", "null"]`）で表す
 *
 * 範囲（0〜配点）や刻み（0.01）はスキーマで縛れないので、受け取った JSON は必ず
 * 検証（`questionGrading.ts` の `validateQuestionGradingResponse`）を通す。
 *
 * main（事業者への送信）と renderer（画面の説明）の両方から引くので `src/lib/shared/` に置く。
 */

type JsonSchemaPrimitiveType =
  "string" | "number" | "integer" | "boolean" | "null" | "object" | "array"

/** このファイルで組み立てる JSON Schema の節。共通の書き方で使える語だけを型に持つ */
export interface GradingJsonSchema {
  readonly type: JsonSchemaPrimitiveType | readonly JsonSchemaPrimitiveType[]
  readonly description?: string
  readonly enum?: readonly string[]
  readonly properties?: Readonly<Record<string, GradingJsonSchema>>
  readonly required?: readonly string[]
  readonly additionalProperties?: false
  readonly items?: GradingJsonSchema
}
