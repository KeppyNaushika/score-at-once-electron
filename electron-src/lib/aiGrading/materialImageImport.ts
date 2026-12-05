/**
 * AI採点の回に添付する資料の画像の取り込み（docs/vlm-grading-design.md）。
 *
 * 画面がファイル（PNG / JPEG / WebP。PDF はページを選んで画像にしたもの）か貼り付けた画像を、
 * 切り出したうえでバイト列で渡してくる。ここで中身を確かめてから、試験フォルダの
 * `ai-materials` に保存し、data ディレクトリからの相対パスを返す。
 *
 * 保存するだけで DB には書かない（行は AI採点を始めるときに作る）。ファイル名は乱数で、
 * 元のファイル名（氏名などが入りうる）は使わない。外部へは何も送らない。
 */

import * as crypto from "crypto"
import * as fsPromises from "fs/promises"
import * as path from "path"

import {
  AI_QUESTION_IMAGE_MAX_SAVED_BYTES,
  AI_QUESTION_IMAGE_MAX_SIDE,
  AI_QUESTION_IMAGE_MAX_SOURCE_BYTES,
} from "@/lib/shared/aiGrading/questionImageLimits"

import {
  flattenOnWhiteToJpeg,
  type ImageHeader,
  orientAndFitInside,
  readImageHeader,
} from "../imageOps"
import { requireSafePathSegment } from "../pathContainment"
import prisma from "../prisma/client"

/** 資料の画像を置く、試験フォルダの中のフォルダ名（archiveValueGuards.ts の規則と揃える） */
export const AI_MATERIALS_DIRECTORY_NAME = "ai-materials"

/** 受け付ける画像の形式（sharp の format の名前） */
const ACCEPTED_FORMATS = new Set(["png", "jpeg", "webp"])

/** 取り込む画像（画面から） */
export interface ImportAiMaterialImageInput {
  examId: string
  /** 画像のバイト列（IPC では Uint8Array で届く） */
  imageBytes: Uint8Array
}

/** 保存する画像（バイト列と拡張子） */
interface EncodedQuestionImage {
  bytes: Buffer
  extension: ".png" | ".jpg"
}

/**
 * 保存する形にする。PNG・JPEG で向きの指定が無く、大きすぎなければそのまま。
 * それ以外（WebP・向きの指定あり・一辺が上限超え）は向きを直して縮め、PNG（JPEG なら JPEG）にする。
 * 大きさの上限を超えるものは JPEG にして縮める
 */
async function encodeQuestionImage(
  source: Buffer
): Promise<EncodedQuestionImage> {
  let header: ImageHeader
  try {
    header = await readImageHeader(source)
  } catch {
    throw new Error("画像として読めませんでした")
  }
  const format = header.format
  if (!ACCEPTED_FORMATS.has(format)) {
    throw new Error("PNG・JPEG・WebP の画像か、PDF を選んでください")
  }
  const width = header.width
  const height = header.height
  if (width === 0 || height === 0) {
    throw new Error("画像の大きさが読めませんでした")
  }

  const isOriented =
    header.orientation !== undefined && header.orientation !== 1
  const isTooLarge =
    width > AI_QUESTION_IMAGE_MAX_SIDE || height > AI_QUESTION_IMAGE_MAX_SIDE
  let encoded: EncodedQuestionImage
  if ((format === "png" || format === "jpeg") && !isOriented && !isTooLarge) {
    encoded = { bytes: source, extension: format === "png" ? ".png" : ".jpg" }
  } else {
    encoded =
      format === "jpeg"
        ? {
            bytes: await orientAndFitInside(
              source,
              AI_QUESTION_IMAGE_MAX_SIDE,
              {
                format: "jpeg",
                jpegQuality: 92,
              }
            ),
            extension: ".jpg",
          }
        : {
            bytes: await orientAndFitInside(
              source,
              AI_QUESTION_IMAGE_MAX_SIDE,
              {
                format: "png",
              }
            ),
            extension: ".png",
          }
  }

  if (encoded.bytes.byteLength <= AI_QUESTION_IMAGE_MAX_SAVED_BYTES) {
    return encoded
  }
  const shrunk = await flattenOnWhiteToJpeg(encoded.bytes, 85)
  if (shrunk.byteLength > AI_QUESTION_IMAGE_MAX_SAVED_BYTES) {
    throw new Error(
      "画像が大きすぎます。範囲を切り出すか、小さい画像にしてください"
    )
  }
  return { bytes: shrunk, extension: ".jpg" }
}

/**
 * 資料の画像を確かめて試験フォルダへ保存し、data ディレクトリからの相対パスを返す。
 * `filesDirectory` は共有するファイルの根（テストでは一時ディレクトリ）
 */
export async function importAiMaterialImage(
  input: ImportAiMaterialImageInput,
  filesDirectory: string
): Promise<{ imagePath: string }> {
  const source = Buffer.from(input.imageBytes)
  if (source.byteLength === 0) throw new Error("画像が空です")
  if (source.byteLength > AI_QUESTION_IMAGE_MAX_SOURCE_BYTES) {
    throw new Error("ファイルが大きすぎます（30MB まで）")
  }
  const encoded = await encodeQuestionImage(source)
  const imagePath = [
    "exams",
    // id が区切りや `..` を含めば例外（取り込み先を試験のフォルダの外へずらさない）
    requireSafePathSegment(input.examId),
    AI_MATERIALS_DIRECTORY_NAME,
    `${crypto.randomUUID()}${encoded.extension}`,
  ].join("/")
  const absolutePath = path.join(filesDirectory, ...imagePath.split("/"))
  await fsPromises.mkdir(path.dirname(absolutePath), { recursive: true })
  await fsPromises.writeFile(absolutePath, encoded.bytes)
  return { imagePath }
}

/** 資料の画像の取り込み先（`exams/<試験>/ai-materials/<ファイル>`）を指すパスか */
function isMaterialImagePath(imagePath: string): boolean {
  const segments = imagePath.split("/")
  return (
    segments.length === 4 &&
    segments[0] === "exams" &&
    segments[2] === AI_MATERIALS_DIRECTORY_NAME &&
    segments.every((segment) => segment !== "" && segment !== "..") &&
    !imagePath.includes("\\")
  )
}

/**
 * 名指しした資料の画像のうち、どの回からも指されていないファイルを消す
 * （取り込んだが AI採点を始めなかった・回を消した）。
 *
 * **消すのは呼び出し側が名指ししたファイルだけ。** フォルダを見回すと、別の端末が取り込んで
 * まだ同期で届いていない行の画像を消してしまう。取り込み先の外を指すパスは無視する
 */
export async function removeUnreferencedMaterialImages(
  imagePaths: readonly string[],
  filesDirectory: string
): Promise<void> {
  const candidatePaths = [...new Set(imagePaths)].filter(isMaterialImagePath)
  if (candidatePaths.length === 0) return
  const referenced = new Set(
    (
      await prisma.aiGradingMaterial.findMany({
        where: { imagePath: { in: candidatePaths } },
      })
    ).map((material) => material.imagePath)
  )
  for (const imagePath of candidatePaths) {
    if (referenced.has(imagePath)) continue
    try {
      await fsPromises.unlink(
        path.join(filesDirectory, ...imagePath.split("/"))
      )
    } catch (fileError: unknown) {
      if (!(
        fileError &&
        typeof fileError === "object" &&
        "code" in fileError &&
        fileError.code === "ENOENT"
      )) {
        console.warn(
          `Failed to delete AI material image ${imagePath}:`,
          fileError
        )
      }
    }
  }
}
