/**
 * AI採点のための答案画像の処理 テスト
 *
 * 合成した答案画像（白い用紙に枠線と黒い記入を描いたもの）だけを使う。
 * - 占有グリッド: 約1mm角のセルで、記入のある位置だけが埋まる（枠線・孤立した黒点は数えない）
 * - 一覧画像用の切り出し: 軸ごとの余白を足し、画像の範囲でクランプし、幅の上限を超えるときだけ縮める
 */

import * as fs from "fs"
import * as os from "os"
import * as path from "path"
import sharp from "sharp"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import {
  cropRegionWithMargin,
  type InkTargetRegion,
  measureAnswerInk,
  type RegionInkMeasurement,
} from "../../electron-src/lib/aiGrading/answerImage"

/** A4 縦の比率に合わせた合成ページ（約 4.76px/mm） */
const PAGE_WIDTH = 1000
const PAGE_HEIGHT = 1414

/** 画素で x 100〜500、y 141〜424 の解答欄 */
const ANSWER_REGION: InkTargetRegion = {
  cropRegionId: "region-answer",
  x: 0.1,
  y: 0.1,
  width: 0.4,
  height: 0.2,
}
const REGION_LEFT = 100
const REGION_TOP = 141
const REGION_RIGHT = 500
const REGION_BOTTOM = 424
/** 印刷された枠線の太さ（px）。解答欄の縁の内側に描く */
const FRAME_THICKNESS = 3

/** 1ch の合成ページ（白で初期化） */
interface SyntheticPage {
  pixels: Buffer
  width: number
  height: number
}

interface PixelBox {
  left: number
  top: number
  right: number
  bottom: number
}

let workDirectory: string

function createWhitePage(width = PAGE_WIDTH, height = PAGE_HEIGHT) {
  return { pixels: Buffer.alloc(width * height, 255), width, height }
}

function fillBox(page: SyntheticPage, box: PixelBox, luminance: number) {
  for (let y = box.top; y < box.bottom; y += 1) {
    page.pixels.fill(
      luminance,
      y * page.width + box.left,
      y * page.width + box.right
    )
  }
}

/** 解答欄の縁に沿って、内側へ FRAME_THICKNESS の黒い枠線を描く */
function drawFrame(page: SyntheticPage) {
  const frameBoxes: PixelBox[] = [
    {
      left: REGION_LEFT,
      top: REGION_TOP,
      right: REGION_RIGHT,
      bottom: REGION_TOP + FRAME_THICKNESS,
    },
    {
      left: REGION_LEFT,
      top: REGION_BOTTOM - FRAME_THICKNESS,
      right: REGION_RIGHT,
      bottom: REGION_BOTTOM,
    },
    {
      left: REGION_LEFT,
      top: REGION_TOP,
      right: REGION_LEFT + FRAME_THICKNESS,
      bottom: REGION_BOTTOM,
    },
    {
      left: REGION_RIGHT - FRAME_THICKNESS,
      top: REGION_TOP,
      right: REGION_RIGHT,
      bottom: REGION_BOTTOM,
    },
  ]
  frameBoxes.forEach((frameBox) => fillBox(page, frameBox, 0))
}

async function savePage(
  page: SyntheticPage,
  fileName: string
): Promise<string> {
  const filePath = path.join(workDirectory, fileName)
  await sharp(page.pixels, {
    raw: { width: page.width, height: page.height, channels: 1 },
  })
    .png()
    .toFile(filePath)
  return filePath
}

/** 決定的な疑似乱数（0 以上 1 未満） */
function createRandomGenerator(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296
    return state / 4294967296
  }
}

/**
 * 全面にむらのある白紙: 輝度 150〜255 の薄いむらに、孤立した真っ黒な点を 12px 間隔で散らす。
 * 黒い点は全画素の 1% 未満なので、normalise() の下限（1パーセンタイル）はむらの側に来る。
 */
function createNoisyBlankPage(): SyntheticPage {
  const page = createWhitePage()
  const nextRandom = createRandomGenerator(20261004)
  page.pixels.forEach((_, pixelIndex) => {
    page.pixels[pixelIndex] = 150 + Math.floor(nextRandom() * 106)
  })
  for (let y = 6; y < page.height; y += 12) {
    for (let x = 6; x < page.width; x += 12) {
      page.pixels[y * page.width + x] = 0
    }
  }
  return page
}

async function measureSingleRegion(
  imagePath: string,
  region: InkTargetRegion = ANSWER_REGION
): Promise<RegionInkMeasurement> {
  const [answer] = await measureAnswerInk(
    [{ studentAnswerImageId: "answer", imagePath }],
    [region],
    { paperSize: "A4" }
  )
  return answer.regions[0]
}

describe("measureAnswerInk", () => {
  let frameOnlyPath: string
  let writtenPath: string
  let noisyBlankPath: string

  beforeAll(async () => {
    workDirectory = fs.mkdtempSync(
      path.join(os.tmpdir(), "ai-answer-image-test-")
    )

    const frameOnlyPage = createWhitePage()
    drawFrame(frameOnlyPage)
    frameOnlyPath = await savePage(frameOnlyPage, "frame-only.png")

    const writtenPage = createWhitePage()
    drawFrame(writtenPage)
    fillBox(writtenPage, { left: 250, top: 250, right: 330, bottom: 300 }, 20)
    writtenPath = await savePage(writtenPage, "written.png")

    noisyBlankPath = await savePage(createNoisyBlankPage(), "noisy-blank.png")
  })

  afterAll(() => {
    fs.rmSync(workDirectory, { recursive: true, force: true })
  })

  it("枠線だけの解答欄では、どのセルも埋まらない（枠線は内側の寄せで除く）", async () => {
    const { inkGrid } = await measureSingleRegion(frameOnlyPath)
    expect(inkGrid.occupiedCells.some(Boolean)).toBe(false)
  })

  it("むらと孤立した黒点だけの白紙は、median(3) で黒点が消えてどのセルも埋まらない", async () => {
    const { inkGrid } = await measureSingleRegion(noisyBlankPath)
    expect(inkGrid.occupiedCells.some(Boolean)).toBe(false)
  })

  it("占有グリッドは内側を約1mm角に区切り、記入のある位置のセルだけが埋まる", async () => {
    const { inkGrid } = await measureSingleRegion(writtenPath)

    // 内側の幅 0.372 × 210mm ≒ 78mm、高さ 0.172 × 297mm ≒ 51mm
    expect(inkGrid.columnCount).toBe(78)
    expect(inkGrid.rowCount).toBe(51)
    expect(inkGrid.originX).toBeCloseTo(0.114)
    expect(inkGrid.originY).toBeCloseTo(0.114)
    expect(inkGrid.occupiedCells).toHaveLength(78 * 51)

    const occupiedCellRects = inkGrid.occupiedCells.flatMap(
      (isOccupied, cellIndex) => {
        if (!isOccupied) return []
        const column = cellIndex % inkGrid.columnCount
        const row = Math.floor(cellIndex / inkGrid.columnCount)
        return [
          {
            left: inkGrid.originX + column * inkGrid.cellWidth,
            top: inkGrid.originY + row * inkGrid.cellHeight,
          },
        ]
      }
    )
    expect(occupiedCellRects.length).toBeGreaterThan(0)

    // 埋まったセルはすべて記入（x 0.25〜0.33、y 250〜300px）の範囲にある
    occupiedCellRects.forEach((cellRect) => {
      expect(cellRect.left).toBeGreaterThanOrEqual(0.25 - inkGrid.cellWidth)
      expect(cellRect.left).toBeLessThan(0.33)
      expect(cellRect.top).toBeGreaterThanOrEqual(
        250 / PAGE_HEIGHT - inkGrid.cellHeight
      )
      expect(cellRect.top).toBeLessThan(300 / PAGE_HEIGHT)
    })
  })

  it("横長の画像では用紙を横向きとして mm に換算する", async () => {
    const landscapePath = await savePage(
      createWhitePage(PAGE_HEIGHT, PAGE_WIDTH),
      "landscape.png"
    )
    const { inkGrid } = await measureSingleRegion(landscapePath)

    // 内側の幅 0.372 × 297mm ≒ 110mm、高さ 0.172 × 210mm ≒ 36mm
    expect(inkGrid.columnCount).toBe(110)
    expect(inkGrid.rowCount).toBe(36)
  })

  it("読み込めない画像と、画像の外にある解答欄は結果に含めない", async () => {
    const outsideRegion: InkTargetRegion = {
      cropRegionId: "region-outside",
      x: 1.2,
      y: 0.1,
      width: 0.2,
      height: 0.2,
    }
    const answers = await measureAnswerInk(
      [
        {
          studentAnswerImageId: "answer-missing",
          imagePath: path.join(workDirectory, "missing.png"),
        },
        { studentAnswerImageId: "answer-written", imagePath: writtenPath },
      ],
      [ANSWER_REGION, outsideRegion],
      { paperSize: "A4" }
    )

    expect(answers.map((answer) => answer.studentAnswerImageId)).toEqual([
      "answer-written",
    ])
    expect(answers[0].regions.map((region) => region.cropRegionId)).toEqual([
      ANSWER_REGION.cropRegionId,
    ])
  })
})

describe("cropRegionWithMargin", () => {
  let pagePath: string

  beforeAll(async () => {
    workDirectory = fs.mkdtempSync(
      path.join(os.tmpdir(), "ai-answer-crop-test-")
    )
    const page = createWhitePage()
    drawFrame(page)
    pagePath = await savePage(page, "page.png")
  })

  afterAll(() => {
    fs.rmSync(workDirectory, { recursive: true, force: true })
  })

  it("軸ごとの余白を足して切り出し、幅の上限を超えるときだけ縦横比を保って縮める", async () => {
    // 幅 (0.07〜0.53) × 1000 = 70〜530 → 460、高さ (0.09〜0.31) × 1414 = 127.3〜438.3 → 127〜438 → 311
    const shrunk = await cropRegionWithMargin(pagePath, ANSWER_REGION, {
      marginX: 0.03,
      marginY: 0.01,
      maxWidth: 230,
    })
    expect(shrunk.width).toBe(230)
    expect(shrunk.height).toBe(Math.round((311 * 230) / 460))
    const metadata = await sharp(shrunk.png).metadata()
    expect(metadata.format).toBe("png")

    // 上限より狭ければ原寸のまま（拡大しない）
    const native = await cropRegionWithMargin(pagePath, ANSWER_REGION, {
      marginX: 0.03,
      marginY: 0.01,
      maxWidth: 800,
    })
    expect(native.width).toBe(460)
    expect(native.height).toBe(311)
  })

  it("余白は画像の範囲でクランプする", async () => {
    const crop = await cropRegionWithMargin(
      pagePath,
      { x: 0, y: 0, width: 0.2, height: 0.1 },
      { marginX: 0.03, marginY: 0.01, maxWidth: 800 }
    )

    // 左・上の余白は画像の外なので付かない。幅 0〜0.23 → 230、高さ 0〜0.11 × 1414 → 156
    expect(crop.width).toBe(230)
    expect(crop.height).toBe(156)
  })
})
