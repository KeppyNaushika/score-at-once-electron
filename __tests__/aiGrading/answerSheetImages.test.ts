/**
 * AI採点の一覧画像（`answerSheetImages.ts`）
 *
 * - 答案を番号の帯付きで左から右・上から下へ並べ、高さの上限で何枚かに分ける
 * - 答案は拡大しない（狭い欄は1行に何件も並ぶ）
 * - どの番号がどの画像に載ったかを返す（並びは渡した順のまま）
 * - 氏名欄・生徒番号欄に掛かった部分は灰色で塗りつぶす（生徒を特定できる形で送らない）
 *
 * 合成したページ画像だけを使う。
 */

import * as fs from "fs"
import * as os from "os"
import * as path from "path"
import sharp from "sharp"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import {
  buildAnswerSheets,
  maskPersonalRegions,
} from "@/electron-src/lib/aiGrading/answerSheetImages"

let workDirectory: string
let pagePath: string

beforeAll(async () => {
  workDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "ai-answer-sheets-"))
  pagePath = path.join(workDirectory, "page.png")
  // 灰色1chのスキャンでも RGB にそろえて積めること
  await sharp({
    create: {
      width: 1000,
      height: 1414,
      channels: 3,
      background: { r: 240, g: 240, b: 240 },
    },
  })
    .greyscale()
    .png()
    .toFile(pagePath)
})

afterAll(() => {
  fs.rmSync(workDirectory, { recursive: true, force: true })
})

describe("一覧画像", () => {
  it("番号の順に並べ、高さの上限で分けて、載せた番号を返す", async () => {
    const answers = Array.from({ length: 12 }, (_, index) => ({
      answerNumber: index + 1,
      imagePath: pagePath,
    }))
    const sheets = await buildAnswerSheets(answers, {
      x: 0.1,
      y: 0.1,
      width: 0.5,
      height: 0.2,
    })

    expect(sheets.length).toBeGreaterThan(1)
    expect(sheets.flatMap((sheet) => sheet.answerNumbers)).toEqual(
      answers.map((answer) => answer.answerNumber)
    )
    for (const sheet of sheets) {
      const metadata = await sharp(sheet.png).metadata()
      // 欄の幅（余白込み 0.56 × 1000）のまま、拡大しない
      expect(metadata.width).toBe(560)
      expect(metadata.height).toBeLessThanOrEqual(1400)
      expect(metadata.channels).toBe(3)
    }
  })
  it("狭い欄は1行に何件も並べる", async () => {
    const answers = Array.from({ length: 4 }, (_, index) => ({
      answerNumber: index + 1,
      imagePath: pagePath,
    }))
    const sheets = await buildAnswerSheets(answers, {
      x: 0.1,
      y: 0.1,
      width: 0.1,
      height: 0.05,
    })
    expect(sheets).toHaveLength(1)
    const metadata = await sharp(sheets[0].png).metadata()
    // 1件の幅は (0.1 + 0.06) × 1000 = 160。4件が1行に並ぶ
    expect(metadata.width).toBe(160 * 4 + 8 * 3)
  })
  it("氏名欄に掛かった部分だけを灰色で塗りつぶす", () => {
    // 10×10 の白い切り出し。ページの 0〜0.1 の範囲を切ったもの
    const pixels = new Uint8Array(10 * 10 * 3).fill(255)
    const masked = maskPersonalRegions(
      pixels,
      { width: 10, height: 10 },
      { x: 0, y: 0, width: 0.1, height: 0.1 },
      // 左上の 0〜0.05 の範囲が氏名欄（切り出しの左上 5×5 画素）
      [{ x: 0, y: 0, width: 0.05, height: 0.05 }]
    )
    const pixelAt = (x: number, y: number) => [
      ...masked.slice((y * 10 + x) * 3, (y * 10 + x) * 3 + 3),
    ]
    expect(pixelAt(0, 0)).toEqual([0xd4, 0xd4, 0xd8])
    expect(pixelAt(4, 4)).toEqual([0xd4, 0xd4, 0xd8])
    expect(pixelAt(5, 5)).toEqual([255, 255, 255])
    // 元の画素は書き換えない
    expect([...pixels.slice(0, 3)]).toEqual([255, 255, 255])
  })
})
