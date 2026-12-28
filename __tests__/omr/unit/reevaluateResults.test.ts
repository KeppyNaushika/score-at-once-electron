/**
 * 閾値の分布からの算出 テスト
 *
 * 塗りつぶし閾値と、消し跡を退けるための濃さの下限を、
 * どちらも答案群の分布から決められることを検証する。
 */

import type {
  CropRegionOmrChoiceOption,
  CropRegionOmrConfig,
} from "@prisma/client"
import { describe, expect, it } from "vitest"

import {
  estimateBlankFillRatio,
  recommendAreaThreshold,
  recommendMinInkDarkness,
  reevaluateWithThreshold,
} from "../../../src/components/exams/07-score-at-once/OMRRecognition/utils/reevaluateResults"
import type {
  BubbleMeasurement,
  CropRegionOmrConfigWithOptions,
  EllipticalInkStats,
  OMRSheetResult,
} from "../../../src/types/omr.types"

const AREA_THRESHOLD = 0.4

/** 濃く一様に塗られた通常のマークを既定とする測定値 */
function measurement(
  choiceIndex: number,
  fillRatio: number,
  ink: Partial<Omit<EllipticalInkStats, "fillRatio">> = {}
): BubbleMeasurement {
  return {
    choiceIndex,
    label: String(choiceIndex),
    fillRatio,
    innerFillRatio: fillRatio,
    rimFillRatio: fillRatio,
    inkDarkness: 0.85,
    ...ink,
  }
}

/** 測定値の並びを1枚の答案の認識結果に仕立てる */
function createSheet(
  examStudentId: string,
  cells: BubbleMeasurement[][]
): OMRSheetResult {
  return {
    success: true,
    examStudentId,
    pageIndex: 0,
    markerDetection: {
      success: true,
      markers: [],
      imageWidth: 1000,
      imageHeight: 1400,
    },
    cellResults: cells.map((bubbleMeasurements, cellIndex) => ({
      label: `omr-row-${cellIndex}`,
      questionPath: [0, cellIndex],
      recognizedValues: [],
      bubbleMeasurements,
      confidence: 1,
    })),
  }
}

/** 4択のうち1つを塗った設問を questionCount 問ぶん並べた答案 */
function createAnsweredSheet(
  examStudentId: string,
  questionCount: number,
  markedInk: Partial<Omit<EllipticalInkStats, "fillRatio">> = {}
): OMRSheetResult {
  return createSheet(
    examStudentId,
    Array.from({ length: questionCount }, () => [
      measurement(0, 0.02),
      measurement(1, 0.92, markedInk),
      measurement(2, 0.03),
      measurement(3, 0.01),
    ])
  )
}

describe("recommendAreaThreshold", () => {
  it("マーク済みと未マークの間に境界を返す", () => {
    const sheets = [
      createAnsweredSheet("student-1", 5),
      createAnsweredSheet("student-2", 5),
    ]

    const threshold = recommendAreaThreshold(sheets)

    expect(threshold).not.toBeNull()
    expect(threshold!).toBeGreaterThan(0.03)
    expect(threshold!).toBeLessThan(0.92)
  })

  it("全員未回答なら null（既定値のままにする）", () => {
    const sheets = [
      createSheet("student-1", [
        [measurement(0, 0.01), measurement(1, 0.02)],
        [measurement(0, 0.03), measurement(1, 0.01)],
      ]),
      createSheet("student-2", [
        [measurement(0, 0.02), measurement(1, 0.01)],
        [measurement(0, 0.01), measurement(1, 0.03)],
      ]),
    ]

    expect(recommendAreaThreshold(sheets)).toBeNull()
  })

  it("認識に失敗したシートは母集団に入れない", () => {
    const failed: OMRSheetResult = {
      success: false,
      pageIndex: 0,
      markerDetection: {
        success: false,
        markers: [],
        imageWidth: 1000,
        imageHeight: 1400,
      },
      cellResults: [],
    }

    expect(recommendAreaThreshold([failed])).toBeNull()
  })
})

describe("recommendMinInkDarkness", () => {
  it("消し跡が混ざっていれば本来のマークとの間に境界を返す", () => {
    // 大半は普通に塗り、2問だけ消し跡が閾値を超えて残っている答案
    const sheets = [
      createSheet("student-1", [
        ...Array.from({ length: 18 }, () => [
          measurement(0, 0.9),
          measurement(1, 0.02),
        ]),
        ...Array.from({ length: 2 }, () => [
          measurement(0, 0.55, { inkDarkness: 0.22 }),
          measurement(1, 0.02),
        ]),
      ]),
    ]

    const minInkDarkness = recommendMinInkDarkness(sheets, AREA_THRESHOLD)

    expect(minInkDarkness).not.toBeNull()
    expect(minInkDarkness!).toBeGreaterThan(0.22)
    expect(minInkDarkness!).toBeLessThan(0.85)
  })

  it("濃さが揃っていれば null（消し跡は無いので棄却を働かせない）", () => {
    const sheets = [
      createAnsweredSheet("student-1", 6),
      createAnsweredSheet("student-2", 6),
    ]

    expect(recommendMinInkDarkness(sheets, AREA_THRESHOLD)).toBeNull()
  })

  it("薄い鉛筆で揃っていても null（一律に薄いのは消し跡ではない）", () => {
    // 色しきい値の自動決定で拾えるようになった薄い鉛筆。
    // ここで棄却してしまうと自動キャリブレーションと衝突する
    const sheets = [
      createAnsweredSheet("student-1", 6, { inkDarkness: 0.28 }),
      createAnsweredSheet("student-2", 6, { inkDarkness: 0.26 }),
    ]

    expect(recommendMinInkDarkness(sheets, AREA_THRESHOLD)).toBeNull()
  })

  it("塗りつぶし閾値を超えたバブルが少なければ null", () => {
    const sheets = [
      createSheet("student-1", [[measurement(0, 0.9), measurement(1, 0.02)]]),
    ]

    expect(recommendMinInkDarkness(sheets, AREA_THRESHOLD)).toBeNull()
  })

  it("薄い側が多数派なら null（筆圧の個人差を消し跡と取り違えない）", () => {
    // 筆圧の強い生徒1人と弱い生徒3人。大津法は必ず2群に割るが、
    // 薄い側が多数なら消し跡ではないので棄却しない
    const sheets = [
      createAnsweredSheet("strong-presser", 6, { inkDarkness: 0.85 }),
      createAnsweredSheet("light-presser-1", 6, { inkDarkness: 0.3 }),
      createAnsweredSheet("light-presser-2", 6, { inkDarkness: 0.28 }),
      createAnsweredSheet("light-presser-3", 6, { inkDarkness: 0.32 }),
    ]

    expect(recommendMinInkDarkness(sheets, AREA_THRESHOLD)).toBeNull()
  })
})

describe("消し跡を退けたセルの下流での扱い", () => {
  const CROP_REGION_ID = "crop-region-0"

  /** 2択の設問のOMR設定を作る（choiceIndex 0 が正解） */
  function createDbConfig(): CropRegionOmrConfigWithOptions {
    const timestamp = new Date("2026-07-26T00:00:00.000Z")
    const choiceOptions: CropRegionOmrChoiceOption[] = [0, 1].map(
      (choiceIndex) => ({
        id: `option-${choiceIndex}`,
        omrConfigId: "omr-row-0",
        choiceIndex,
        label: String(choiceIndex),
        isCorrect: choiceIndex === 0,
        shape: "ellipse",
        normalizedCx: 0.1 + choiceIndex * 0.1,
        normalizedCy: 0.5,
        normalizedWidth: 0.03,
        normalizedHeight: 0.02,
        createdAt: timestamp,
        updatedAt: timestamp,
      })
    )
    const config: CropRegionOmrConfig = {
      id: "omr-row-0",
      cropRegionId: CROP_REGION_ID,
      order: 0,
      label: null,
      type: "choice",
      numChoices: 2,
      choiceLayout: "horizontal",
      colorThreshold: null,
      areaThreshold: null,
      createdAt: timestamp,
      updatedAt: timestamp,
    }
    return { ...config, choiceOptions }
  }

  /** 1セルだけの答案を再評価し、採点エントリを取り出す */
  function evaluateSingleCell(
    bubbleMeasurements: BubbleMeasurement[],
    minInkDarkness: number | null
  ) {
    const sheet = createSheet("student-1", [bubbleMeasurements])
    const { scoreEntries } = reevaluateWithThreshold({
      sheetResults: [sheet],
      omrConfigs: [createDbConfig()],
      pointsMap: { [CROP_REGION_ID]: 5 },
      areaThreshold: AREA_THRESHOLD,
      confidenceThreshold: 0.7,
      minInkDarkness,
      unorderedRegionIds: [],
    })
    return scoreEntries.get("student-1")![0]
  }

  it("唯一の塗りが消し跡と判断されたセルは保留になる（未回答で確定させない）", () => {
    const entry = evaluateSingleCell(
      [measurement(0, 0.62, { inkDarkness: 0.22 }), measurement(1, 0.02)],
      0.45
    )

    // 認識としては未回答だが、退けた判断が黙って0点にならないよう保留にする
    expect(entry.status).toBe("pending")
    expect(entry.score).toBe(0)
  })

  it("信頼度閾値を0にしても消し跡セルは保留のまま", () => {
    const sheet = createSheet("student-1", [
      [measurement(0, 0.92), measurement(1, 0.55, { inkDarkness: 0.2 })],
    ])
    const { scoreEntries } = reevaluateWithThreshold({
      sheetResults: [sheet],
      omrConfigs: [createDbConfig()],
      pointsMap: { [CROP_REGION_ID]: 5 },
      areaThreshold: AREA_THRESHOLD,
      // ユーザーが信頼度による保留を無効化しても、退けた判断は人が見る
      confidenceThreshold: 0,
      minInkDarkness: 0.45,
      unorderedRegionIds: [],
    })

    expect(scoreEntries.get("student-1")![0].status).toBe("pending")
  })

  it("消し跡が無ければ従来どおり採点される", () => {
    const entry = evaluateSingleCell(
      [measurement(0, 0.92), measurement(1, 0.02)],
      null
    )

    expect(entry.status).toBe("correct")
    expect(entry.score).toBe(5)
  })
})

describe("複数正解の設問の部分点", () => {
  const CROP_REGION_ID = "crop-region-0"

  /** 4択で、correctChoiceIndices が正解の設問のOMR設定を作る */
  function createMultiCorrectConfig(
    correctChoiceIndices: number[]
  ): CropRegionOmrConfigWithOptions {
    const timestamp = new Date("2026-07-26T00:00:00.000Z")
    const choiceOptions: CropRegionOmrChoiceOption[] = [0, 1, 2, 3].map(
      (choiceIndex) => ({
        id: `option-${choiceIndex}`,
        omrConfigId: "omr-row-0",
        choiceIndex,
        label: String(choiceIndex),
        isCorrect: correctChoiceIndices.includes(choiceIndex),
        shape: "ellipse",
        normalizedCx: 0.1 + choiceIndex * 0.1,
        normalizedCy: 0.5,
        normalizedWidth: 0.03,
        normalizedHeight: 0.02,
        createdAt: timestamp,
        updatedAt: timestamp,
      })
    )
    const config: CropRegionOmrConfig = {
      id: "omr-row-0",
      cropRegionId: CROP_REGION_ID,
      order: 0,
      label: null,
      type: "choice",
      numChoices: 4,
      choiceLayout: "horizontal",
      colorThreshold: null,
      areaThreshold: null,
      createdAt: timestamp,
      updatedAt: timestamp,
    }
    return { ...config, choiceOptions }
  }

  /** markedChoiceIndices を塗った1セルの答案を再評価し、採点エントリと集計を返す */
  function evaluateMarks(
    correctChoiceIndices: number[],
    markedChoiceIndices: number[],
    points: number,
    confidenceThreshold = 0.7
  ) {
    const sheet = createSheet("student-1", [
      [0, 1, 2, 3].map((choiceIndex) =>
        measurement(
          choiceIndex,
          markedChoiceIndices.includes(choiceIndex) ? 0.92 : 0.02
        )
      ),
    ])
    const { scoreEntries, summary } = reevaluateWithThreshold({
      sheetResults: [sheet],
      omrConfigs: [createMultiCorrectConfig(correctChoiceIndices)],
      pointsMap: { [CROP_REGION_ID]: points },
      areaThreshold: AREA_THRESHOLD,
      confidenceThreshold,
      minInkDarkness: null,
      unorderedRegionIds: [],
    })
    return { entry: scoreEntries.get("student-1")![0], summary }
  }

  it("正解2つのうち1つだけ選ぶと、配点の半分の部分点になる", () => {
    const { entry, summary } = evaluateMarks([0, 2], [0], 10)

    expect(entry.status).toBe("partial")
    expect(entry.score).toBe(5)
    expect(entry.maxPoints).toBe(10)
    expect(summary.partial).toBe(1)
  })

  it("部分点は切り捨てる（正解3つのうち1つ・配点10 → 3点）", () => {
    const { entry } = evaluateMarks([0, 1, 2], [1], 10)

    expect(entry.status).toBe("partial")
    expect(entry.score).toBe(3)
  })

  it("複数正解の設問で正解を1つも選んでいなければ不正解のまま", () => {
    const { entry } = evaluateMarks([0, 2], [1], 10)

    expect(entry.status).toBe("incorrect")
    expect(entry.score).toBe(0)
  })

  it("複数正解を全て選べば満点（信頼度のしきい値を外したとき）", () => {
    const { entry } = evaluateMarks([0, 2], [0, 2], 10, 0)

    expect(entry.status).toBe("correct")
    expect(entry.score).toBe(10)
  })

  it("複数正解を全て選べば、既定のしきい値でも満点（保留に回さない）", () => {
    // 2つ以上塗られたセルの信頼度を一律に下げていたため、正しく塗った答案だけが
    // 人の確認へ回っていた（#1444）
    const { entry } = evaluateMarks([0, 2], [0, 2], 10)

    expect(entry.status).toBe("correct")
    expect(entry.score).toBe(10)
  })

  it("正解が1つの設問では、外しても部分点にしない", () => {
    const { entry } = evaluateMarks([0], [1], 10)

    expect(entry.status).toBe("incorrect")
    expect(entry.score).toBe(0)
  })

  it("配点の無い設問は満点でも0点", () => {
    const sheet = createSheet("student-1", [
      [measurement(0, 0.92), measurement(1, 0.02)],
    ])
    const { scoreEntries } = reevaluateWithThreshold({
      sheetResults: [sheet],
      omrConfigs: [createMultiCorrectConfig([0])],
      pointsMap: {},
      areaThreshold: AREA_THRESHOLD,
      confidenceThreshold: 0.7,
      minInkDarkness: null,
      unorderedRegionIds: [],
    })
    const entry = scoreEntries.get("student-1")![0]

    expect(entry.status).toBe("correct")
    expect(entry.score).toBe(0)
    expect(entry.maxPoints).toBe(0)
  })
})

describe("完答の枠（マーク欄の行が複数）", () => {
  const CROP_REGION_ID = "crop-region-full-credit"

  /** 2択の行。correctChoiceIndex が正解 */
  function createRow(
    rowIndex: number,
    correctChoiceIndex: number
  ): CropRegionOmrConfigWithOptions {
    const timestamp = new Date("2026-12-21T00:00:00.000Z")
    const rowId = `omr-row-${rowIndex}`
    const choiceOptions: CropRegionOmrChoiceOption[] = [0, 1].map(
      (choiceIndex) => ({
        id: `${rowId}-option-${choiceIndex}`,
        omrConfigId: rowId,
        choiceIndex,
        label: String(choiceIndex),
        isCorrect: choiceIndex === correctChoiceIndex,
        shape: "ellipse",
        normalizedCx: 0.1 + choiceIndex * 0.1,
        normalizedCy: 0.2 + rowIndex * 0.1,
        normalizedWidth: 0.03,
        normalizedHeight: 0.02,
        createdAt: timestamp,
        updatedAt: timestamp,
      })
    )
    const config: CropRegionOmrConfig = {
      id: rowId,
      cropRegionId: CROP_REGION_ID,
      order: rowIndex,
      label: rowIndex === 0 ? "ア" : "イ",
      type: "choice",
      numChoices: 2,
      choiceLayout: "horizontal",
      colorThreshold: null,
      areaThreshold: null,
      createdAt: timestamp,
      updatedAt: timestamp,
    }
    return { ...config, choiceOptions }
  }

  /** ア=0・イ=1 が正答の枠に、行ごとに選んだ選択肢を塗った答案を再評価する */
  function evaluateRows(
    markedChoiceIndexByRow: number[],
    options: {
      unordered?: boolean
      ink?: Partial<Omit<EllipticalInkStats, "fillRatio">>
      minInkDarkness?: number | null
    } = {}
  ) {
    const sheet = createSheet(
      "student-1",
      markedChoiceIndexByRow.map((markedChoiceIndex, rowIndex) =>
        [0, 1].map((choiceIndex) =>
          choiceIndex === markedChoiceIndex
            ? measurement(choiceIndex, 0.92, rowIndex === 1 ? options.ink : {})
            : measurement(choiceIndex, 0.02)
        )
      )
    )
    const { scoreEntries, summary } = reevaluateWithThreshold({
      sheetResults: [sheet],
      omrConfigs: [createRow(0, 0), createRow(1, 1)],
      pointsMap: { [CROP_REGION_ID]: 4 },
      areaThreshold: AREA_THRESHOLD,
      confidenceThreshold: 0.7,
      minInkDarkness: options.minInkDarkness ?? null,
      unorderedRegionIds: options.unordered ? [CROP_REGION_ID] : [],
    })
    return { entries: scoreEntries.get("student-1")!, summary }
  }

  it("全部の行が合えば、枠1つの採点エントリとして配点が入る", () => {
    const { entries, summary } = evaluateRows([0, 1])

    expect(entries).toHaveLength(1)
    expect(entries[0].cropRegionId).toBe(CROP_REGION_ID)
    expect(entries[0].status).toBe("correct")
    expect(entries[0].score).toBe(4)
    expect(entries[0].recognizedValues).toEqual(["0", "1"])
    expect(summary.total).toBe(1)
  })

  it("1行でも違えば誤答で、部分点にしない", () => {
    const { entries } = evaluateRows([0, 0])

    expect(entries[0].status).toBe("incorrect")
    expect(entries[0].score).toBe(0)
  })

  it("順不同なら入れ替えても正答、順序ありなら誤答", () => {
    expect(evaluateRows([1, 0], { unordered: true }).entries[0].status).toBe(
      "correct"
    )
    expect(evaluateRows([1, 0]).entries[0].status).toBe("incorrect")
  })

  it("どれか1行でも消し跡を退けたら、枠ごと保留にする", () => {
    const { entries, summary } = evaluateRows([0, 1], {
      ink: { inkDarkness: 0.2 },
      minInkDarkness: 0.5,
    })

    expect(entries[0].status).toBe("pending")
    expect(entries[0].hasResidue).toBe(true)
    expect(summary.residue).toBe(1)
  })
})

describe("バブルの中に数字を刷った用紙の信頼度", () => {
  const CROP_REGION_ID = "crop-region-printed"

  /** 4択で choiceIndex 2 が正解の設問 */
  function createPrintedConfig(): CropRegionOmrConfigWithOptions {
    const timestamp = new Date("2026-12-28T00:00:00.000Z")
    const choiceOptions: CropRegionOmrChoiceOption[] = [0, 1, 2, 3].map(
      (choiceIndex) => ({
        id: `option-${choiceIndex}`,
        omrConfigId: "omr-row-0",
        choiceIndex,
        label: String(choiceIndex),
        isCorrect: choiceIndex === 2,
        shape: "ellipse",
        normalizedCx: 0.1 + choiceIndex * 0.1,
        normalizedCy: 0.5,
        normalizedWidth: 0.03,
        normalizedHeight: 0.02,
        createdAt: timestamp,
        updatedAt: timestamp,
      })
    )
    const config: CropRegionOmrConfig = {
      id: "omr-row-0",
      cropRegionId: CROP_REGION_ID,
      order: 0,
      label: null,
      type: "choice",
      numChoices: 4,
      choiceLayout: "horizontal",
      colorThreshold: null,
      areaThreshold: null,
      createdAt: timestamp,
      updatedAt: timestamp,
    }
    return { ...config, choiceOptions }
  }

  /**
   * 解答用紙作成で作った用紙を測った値に近いもの。塗っていないバブルも輪郭と数字で
   * 2割ほど暗く、塗ったバブルは8割弱
   */
  const printedRow = (firstChoiceFillRatio: number) => [
    measurement(0, firstChoiceFillRatio),
    measurement(1, 0.176),
    measurement(2, 0.777),
    measurement(3, 0.216),
  ]

  /** 3人分を再評価し、最初の生徒の採点エントリを返す。他の2人はふつうの答案 */
  function evaluateClass(firstChoiceFillRatio: number) {
    const sheets = [
      createSheet("student-0", [printedRow(firstChoiceFillRatio)]),
      createSheet("student-1", [printedRow(0.222)]),
      createSheet("student-2", [printedRow(0.222)]),
    ]
    const { scoreEntries } = reevaluateWithThreshold({
      sheetResults: sheets,
      omrConfigs: [createPrintedConfig()],
      pointsMap: { [CROP_REGION_ID]: 1 },
      areaThreshold: 0.5,
      confidenceThreshold: 0.7,
      minInkDarkness: null,
      unorderedRegionIds: [],
    })
    return scoreEntries.get("student-0")![0]
  }

  it("はっきり塗った答案は、既定の信頼度の閾値でも保留にしない", () => {
    // 0 から測っていた頃は、塗っていないバブル（0.22）が閾値 0.5 に近く見えて
    // 信頼度が 0.55 になり、全部が保留に回っていた
    const entry = evaluateClass(0.222)

    expect(entry.status).toBe("correct")
  })

  it("塗っていないはずのバブルが閾値に近ければ、刷った用紙でも保留にする", () => {
    // 消し残しや薄い塗りで、閾値 0.5 の手前まで暗いバブル
    const entry = evaluateClass(0.45)

    expect(entry.status).toBe("pending")
  })
})

describe("estimateBlankFillRatio", () => {
  it("塗っていないバブルの水準を返す（何も刷っていないバブルならほぼ 0）", () => {
    const sheets = [
      createAnsweredSheet("student-1", 5),
      createAnsweredSheet("student-2", 5),
    ]

    expect(estimateBlankFillRatio(sheets, AREA_THRESHOLD)).toBeCloseTo(0.02)
  })

  it("バブルが少なすぎれば 0（0 から測る）", () => {
    const sheets = [
      createSheet("student-1", [[measurement(0, 0.9), measurement(1, 0.2)]]),
    ]

    expect(estimateBlankFillRatio(sheets, AREA_THRESHOLD)).toBe(0)
  })
})
