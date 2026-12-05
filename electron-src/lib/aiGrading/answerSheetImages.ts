/**
 * AI採点の一覧画像（docs/vlm-grading-design.md）。設問1問分の答案を、番号の帯を付けて並べた画像にする。
 *
 * 答案は左から右へ並べ、幅に収まらなくなったら次の行へ、高さの上限を超えるところで次の画像へ分ける
 * （狭い欄なら1行に何件も並び、広い欄なら1行に1件になる）。答案は拡大しない（拡大しても情報は増えず、
 * 送る画素だけが増える）。幅の上限を超える答案だけを縮める。
 * 番号は 1〜N の連番だけで、氏名・生徒番号は画像に入れない。広めに切り出すので氏名欄・生徒番号欄
 * （STUDENT_NAME / STUDENT_ID の採点領域）が写り込むことがあり、掛かった部分は灰色で塗りつぶしてから送る
 * （匿名採点の塗りと同じ色）。PNG にはメタデータを付けない。
 *
 * 大きさの値は、Claude Code で一覧画像を目で採点した試行から得た初期値（要測定）:
 * 幅は 700〜900 画素、余白は左右 3%・上下 1.5% だった。事業者は大きすぎる画像を縮めてから
 * 読むので、縮められない大きさ（長辺 1568 画素・約 115 万画素）に収める。
 */

import { composeOnWhiteToPng, decodeRgb } from "../imageOps"
import { cropRegionWithMargin } from "./answerImage"

/** 一覧画像の幅の上限（画素）。これより広い答案は縮める */
const SHEET_WIDTH = 800
/** 一覧画像の高さの上限（画素） */
const SHEET_MAX_HEIGHT = 1400
/** 番号の帯の高さ（画素） */
const LABEL_HEIGHT = 34
/** 答案と答案の間（画素） */
const TILE_GAP = 8
/** 切り出しの余白（用紙比）。スキャンのずれに備えて広めに取る */
export const ANSWER_MARGIN = { marginX: 0.03, marginY: 0.015 }

/** 用紙比の矩形 */
interface NormalizedRect {
  x: number
  y: number
  width: number
  height: number
}

/** 一覧画像に載せる答案1件 */
export interface SheetAnswer {
  /** 帯に書く番号（1〜N） */
  answerNumber: number
  /** 答案画像の絶対パス */
  imagePath: string
}

/** 一覧画像1枚（PNG と、載せた答案の番号） */
export interface AnswerSheet {
  png: Buffer
  answerNumbers: number[]
}

/**
 * 数字の 5×7 の点の形（上の行から。1 が点）。帯の数字を、フォントに頼らず画素で描く
 * （端末ごとにフォントが違っても、web 版でも同じ絵になる）
 */
const DIGIT_GLYPHS: Readonly<Record<string, readonly string[]>> = {
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  "3": ["11111", "00010", "00100", "00010", "00001", "10001", "01110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
}
/** 数字の点1つの大きさ（画素） */
const GLYPH_SCALE = 3
const LABEL_BACKGROUND = [0x1d, 0x4e, 0xd8] as const
const LABEL_FOREGROUND = [0xff, 0xff, 0xff] as const

/** 隠した部分の色（匿名採点の氏名欄の塗りと同じ灰色。`nameRegionMasks.ts`） */
const MASK_FILL = [0xd4, 0xd4, 0xd8] as const

/**
 * 切り出しの画素のうち、氏名欄・生徒番号欄に掛かる部分を塗りつぶす（書き換えた写しを返す）。
 * `pageRect` は切り出したページ上の範囲、`maskRegions` はページ上の欄（どちらも用紙比）
 */
export function maskPersonalRegions(
  pixels: Uint8Array,
  size: { width: number; height: number },
  pageRect: NormalizedRect,
  maskRegions: readonly NormalizedRect[]
): Uint8Array {
  if (maskRegions.length === 0) return pixels
  const masked = Uint8Array.from(pixels)
  const toX = (pageX: number) =>
    Math.round(((pageX - pageRect.x) / pageRect.width) * size.width)
  const toY = (pageY: number) =>
    Math.round(((pageY - pageRect.y) / pageRect.height) * size.height)
  for (const region of maskRegions) {
    const left = Math.max(0, toX(region.x))
    const right = Math.min(size.width, toX(region.x + region.width))
    const top = Math.max(0, toY(region.y))
    const bottom = Math.min(size.height, toY(region.y + region.height))
    for (let y = top; y < bottom; y += 1) {
      for (let x = left; x < right; x += 1) {
        masked.set(MASK_FILL, (y * size.width + x) * 3)
      }
    }
  }
  return masked
}

/** 番号の帯（青地に白の数字）の RGB の画素 */
function labelPixels(answerNumber: number, width: number): Uint8Array {
  const pixels = new Uint8Array(width * LABEL_HEIGHT * 3)
  for (let offset = 0; offset < pixels.length; offset += 3) {
    pixels.set(LABEL_BACKGROUND, offset)
  }
  const top = Math.floor((LABEL_HEIGHT - 7 * GLYPH_SCALE) / 2)
  ;[...String(answerNumber)].forEach((digit, digitIndex) => {
    const glyph = DIGIT_GLYPHS[digit] ?? []
    const left = 10 + digitIndex * 6 * GLYPH_SCALE
    glyph.forEach((row, rowIndex) => {
      ;[...row].forEach((dot, columnIndex) => {
        if (dot !== "1") return
        for (let dy = 0; dy < GLYPH_SCALE; dy += 1) {
          for (let dx = 0; dx < GLYPH_SCALE; dx += 1) {
            const x = left + columnIndex * GLYPH_SCALE + dx
            const y = top + rowIndex * GLYPH_SCALE + dy
            if (x < width) pixels.set(LABEL_FOREGROUND, (y * width + x) * 3)
          }
        }
      })
    })
  })
  return pixels
}

/** 画素を RGB（3ch）にそろえる（グレースケールのスキャンは1chで届く） */
function toThreeChannels(data: Uint8Array, channels: number): Uint8Array {
  if (channels === 3) return data
  const pixelCount = data.length / channels
  const rgb = new Uint8Array(pixelCount * 3)
  for (let index = 0; index < pixelCount; index += 1) {
    const value = data[index * channels]
    rgb[index * 3] = value
    rgb[index * 3 + 1] = channels >= 3 ? data[index * channels + 1] : value
    rgb[index * 3 + 2] = channels >= 3 ? data[index * channels + 2] : value
  }
  return rgb
}

/** 模範解答の欄を、答案と同じ広さ・同じ幅で切り出す */
export async function cropModelAnswer(
  imagePath: string,
  region: NormalizedRect
): Promise<Buffer> {
  return (
    await cropRegionWithMargin(imagePath, region, {
      ...ANSWER_MARGIN,
      maxWidth: SHEET_WIDTH,
    })
  ).png
}

/** 一覧画像に重ねる1枚（RGB の画素と位置） */
interface SheetLayer {
  data: Uint8Array
  width: number
  height: number
  left: number
  top: number
}

/**
 * 答案を番号の帯付きで左から右・上から下へ並べ、高さの上限に収まるように何枚かの PNG に分ける。
 * 1件だけで上限を超える答案は、その1件だけで1枚にする
 */
export async function buildAnswerSheets(
  answers: readonly SheetAnswer[],
  region: NormalizedRect,
  /** そのページの氏名欄・生徒番号欄（用紙比）。切り出しに掛かった部分を塗りつぶす */
  maskRegions: readonly NormalizedRect[] = []
): Promise<AnswerSheet[]> {
  const sheets: AnswerSheet[] = []
  let layers: SheetLayer[] = []
  let answerNumbers: number[] = []
  /** 今の行の上端・左端の次・行の高さ */
  let rowTop = 0
  let rowLeft = 0
  let rowHeight = 0
  let sheetWidth = 0

  const flush = async () => {
    if (layers.length === 0) return
    sheets.push({
      png: await composeOnWhiteToPng(
        { width: sheetWidth, height: rowTop + rowHeight },
        layers
      ),
      answerNumbers,
    })
    layers = []
    answerNumbers = []
    rowTop = 0
    rowLeft = 0
    rowHeight = 0
    sheetWidth = 0
  }

  for (const answer of answers) {
    const crop = await cropRegionWithMargin(answer.imagePath, region, {
      ...ANSWER_MARGIN,
      maxWidth: SHEET_WIDTH,
    })
    const tileHeight = LABEL_HEIGHT + crop.height
    // 今の行に収まらなければ次の行へ。次の行が高さの上限を超えれば次の画像へ
    if (rowLeft > 0 && rowLeft + TILE_GAP + crop.width > SHEET_WIDTH) {
      rowTop += rowHeight + TILE_GAP
      rowLeft = 0
      rowHeight = 0
    }
    if (
      layers.length > 0 &&
      rowTop + Math.max(rowHeight, tileHeight) > SHEET_MAX_HEIGHT
    ) {
      await flush()
    }
    const left = rowLeft === 0 ? 0 : rowLeft + TILE_GAP
    layers.push({
      data: labelPixels(answer.answerNumber, crop.width),
      width: crop.width,
      height: LABEL_HEIGHT,
      left,
      top: rowTop,
    })
    const cropPixels = await decodeRgb(crop.png)
    layers.push({
      data: maskPersonalRegions(
        toThreeChannels(cropPixels.data, cropPixels.channels),
        { width: cropPixels.width, height: cropPixels.height },
        crop.pageRect,
        maskRegions
      ),
      width: cropPixels.width,
      height: cropPixels.height,
      left,
      top: rowTop + LABEL_HEIGHT,
    })
    answerNumbers.push(answer.answerNumber)
    rowLeft = left + crop.width
    rowHeight = Math.max(rowHeight, tileHeight)
    sheetWidth = Math.max(sheetWidth, rowLeft)
  }
  await flush()
  return sheets
}
