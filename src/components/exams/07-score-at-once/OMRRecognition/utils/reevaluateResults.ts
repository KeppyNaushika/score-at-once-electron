/**
 * OMR認識結果の閾値再評価ユーティリティ
 *
 * キャッシュ済みの測定値に対して新しいareaThresholdを適用し、
 * 認識結果・採点ステータス・サマリーを再計算する。
 * IPC不要のレンダラー完結処理。
 */

import { evaluateChoiceBubbles } from "@/lib/omr/choiceEvaluation"
import { combineOmrRows } from "@/lib/omr/omrRowsEvaluation"
import { computeOtsuThreshold } from "@/lib/omr/otsuThreshold"
import type {
  CropRegionOmrConfigWithOptions,
  OMRCellResult,
  OMRSheetResult,
} from "@/types/omr.types"

/** 自動採点エントリ */
export interface ReevaluatedScoreEntry {
  label: string
  cropRegionId?: string
  questionPath: number[]
  /** 消し跡と判断して退けた塗りがあるか（保留の理由の区別に使う） */
  hasResidue: boolean
  status:
    | "correct"
    | "incorrect"
    | "partial"
    | "no_answer"
    | "double_mark"
    | "pending"
  score: number
  maxPoints: number
  recognizedValues: string[]
}

export interface ScoringResultSummary {
  correct: number
  incorrect: number
  noAnswer: number
  doubleMark: number
  partial: number
  pending: number
  /** 消し跡と判断して塗りを退けたセル数（pending の内訳） */
  residue: number
  total: number
}

interface ReevaluationInput {
  sheetResults: OMRSheetResult[]
  omrConfigs: CropRegionOmrConfigWithOptions[]
  pointsMap: Record<string, number>
  areaThreshold: number
  confidenceThreshold: number
  /** マークと見なす濃さの下限（消し跡の棄却に使う）。null なら濃さでは棄却しない */
  minInkDarkness: number | null
  /** 順不同の採点領域の id（完答の枠で、行の答えの順序を問わないもの） */
  unorderedRegionIds: string[]
}

/** マーク欄の1行の設定と、その行の認識結果 */
interface RowResult {
  row: CropRegionOmrConfigWithOptions
  cellResult: OMRCellResult
}

interface ReevaluationOutput {
  updatedSheetResults: OMRSheetResult[]
  scoreEntries: Map<string, ReevaluatedScoreEntry[]>
  summary: ScoringResultSummary
}

/**
 * キャッシュ済みの測定値から閾値を変えて認識結果を再評価する
 *
 * 判定は main 側の認識と同じ evaluateChoiceBubbles に委ねる。
 * 手書き数字型セルは測定値を持たないので元の結果をそのまま保持する。
 */
export function reevaluateWithThreshold(
  input: ReevaluationInput
): ReevaluationOutput {
  const {
    sheetResults,
    omrConfigs,
    pointsMap,
    areaThreshold,
    confidenceThreshold,
    minInkDarkness,
    unorderedRegionIds,
  } = input

  const allEntries = new Map<string, ReevaluatedScoreEntry[]>()
  const updatedSheetResults: OMRSheetResult[] = []
  const rowById = new Map(
    omrConfigs.map((omrConfig) => [omrConfig.id, omrConfig])
  )
  const unorderedRegions = new Set(unorderedRegionIds)
  const blankFillRatio = estimateBlankFillRatio(sheetResults, areaThreshold)

  for (const sheet of sheetResults) {
    if (!sheet.success || !sheet.examStudentId) {
      updatedSheetResults.push(sheet)
      continue
    }

    // 行ごとに閾値で判定し直す（認識のセルは行1つ。鍵は行の id）
    const updatedCellResults = sheet.cellResults.map((cellResult) => {
      const row = rowById.get(cellResult.label)
      if (!cellResult.bubbleMeasurements || !row || row.type !== "choice") {
        return cellResult
      }
      return reevaluateChoiceCell(
        cellResult,
        row,
        areaThreshold,
        minInkDarkness,
        blankFillRatio
      )
    })

    // 採点の行は枠に1つなので、行を枠ごとに集めてから採点エントリにする
    const rowResultsByRegion = new Map<string, RowResult[]>()
    for (const cellResult of updatedCellResults) {
      const row = rowById.get(cellResult.label)
      if (!row) continue
      const rowResults = rowResultsByRegion.get(row.cropRegionId) ?? []
      rowResults.push({ row, cellResult })
      rowResultsByRegion.set(row.cropRegionId, rowResults)
    }
    const entries = [...rowResultsByRegion].map(([cropRegionId, rowResults]) =>
      buildRegionEntry({
        cropRegionId,
        rowResults,
        unordered: unorderedRegions.has(cropRegionId),
        maxPoints: pointsMap[cropRegionId] ?? 0,
        confidenceThreshold,
      })
    )

    updatedSheetResults.push({ ...sheet, cellResults: updatedCellResults })
    allEntries.set(sheet.examStudentId, entries)
  }

  // サマリーはエントリのstatusから集計
  const summary = countSummary(allEntries)

  return { updatedSheetResults, scoreEntries: allEntries, summary }
}

/**
 * 選択式セルの測定値から新しいareaThresholdで再判定する
 *
 * 判定ロジックは main 側の認識と同じ evaluateChoiceBubbles を使う。
 */
function reevaluateChoiceCell(
  cellResult: OMRCellResult,
  config: CropRegionOmrConfigWithOptions,
  areaThreshold: number,
  minInkDarkness: number | null,
  blankFillRatio: number
): OMRCellResult {
  const evaluation = evaluateChoiceBubbles({
    bubbleMeasurements: cellResult.bubbleMeasurements!,
    correctChoiceIndices: config.choiceOptions
      .filter((option) => option.isCorrect)
      .map((option) => option.choiceIndex),
    areaThreshold,
    minInkDarkness,
    blankFillRatio,
  })

  return {
    ...cellResult,
    recognizedValues: evaluation.recognizedValues,
    residueChoiceIndices: evaluation.residueChoiceIndices,
    confidence: evaluation.confidence,
    autoScoreStatus: evaluation.autoScoreStatus,
  }
}

/**
 * 採点枠1つの採点エントリを作る。
 *
 * 行が1つの枠は、その行の認識結果をそのまま使う（1行に正答が複数ある設問の部分点も効く）。
 * 行が複数の枠（完答）は `combineOmrRows` で行の判定を合わせ、部分点は出さない。
 * どれか1行でも低信頼・消し跡なら、合わせた結果の信頼度・消し跡に乗って枠ごと保留になる
 */
function buildRegionEntry(input: {
  cropRegionId: string
  rowResults: RowResult[]
  unordered: boolean
  maxPoints: number
  confidenceThreshold: number
}): ReevaluatedScoreEntry {
  const {
    cropRegionId,
    rowResults,
    unordered,
    maxPoints,
    confidenceThreshold,
  } = input
  const orderedRowResults = [...rowResults].sort(
    (rowResultA, rowResultB) => rowResultA.row.order - rowResultB.row.order
  )
  const [firstRowResult] = orderedRowResults
  if (orderedRowResults.length === 1) {
    return buildEntryFromCellResult(
      cropRegionId,
      firstRowResult.cellResult,
      firstRowResult.row,
      maxPoints,
      confidenceThreshold
    )
  }

  const regionJudgment = combineOmrRows(
    orderedRowResults.map(({ row, cellResult }) => ({
      autoScoreStatus: cellResult.autoScoreStatus ?? "no_answer",
      recognizedValues: cellResult.recognizedValues,
      confidence: cellResult.confidence,
      residueChoiceIndices: cellResult.residueChoiceIndices ?? [],
      correctLabels: row.choiceOptions
        .filter((option) => option.isCorrect)
        .map((option) => option.label),
    })),
    { unordered }
  )
  return buildEntryFromCellResult(
    cropRegionId,
    {
      label: cropRegionId,
      questionPath: firstRowResult.cellResult.questionPath,
      recognizedValues: regionJudgment.recognizedValues,
      confidence: regionJudgment.confidence,
      residueChoiceIndices: orderedRowResults.flatMap(
        ({ cellResult }) => cellResult.residueChoiceIndices ?? []
      ),
      autoScoreStatus: regionJudgment.autoScoreStatus,
    },
    undefined,
    maxPoints,
    confidenceThreshold
  )
}

/**
 * 認識結果1つから採点エントリを構築（部分点・低信頼チェック含む）
 */
function buildEntryFromCellResult(
  cropRegionId: string,
  cellResult: OMRCellResult,
  config: CropRegionOmrConfigWithOptions | undefined,
  maxPoints: number,
  confidenceThreshold: number
): ReevaluatedScoreEntry {
  let status: ReevaluatedScoreEntry["status"]
  let score: number

  switch (cellResult.autoScoreStatus) {
    case "correct":
      status = "correct"
      score = maxPoints
      break
    case "incorrect":
      status = "incorrect"
      score = 0
      break
    case "no_answer":
      status = "no_answer"
      score = 0
      break
    case "ambiguous":
      status = "double_mark"
      score = 0
      break
    default:
      status = "no_answer"
      score = 0
  }

  // 部分点チェック
  if (
    config?.type === "choice" &&
    status === "incorrect" &&
    cellResult.recognizedValues.length > 0
  ) {
    const correctLabels = config.choiceOptions
      .filter((option) => option.isCorrect)
      .map((option) => option.label)
    if (correctLabels.length > 1) {
      const correctCount = cellResult.recognizedValues.filter((value) =>
        correctLabels.includes(value)
      ).length
      if (correctCount > 0 && correctCount < correctLabels.length) {
        status = "partial"
        score = Math.floor((maxPoints * correctCount) / correctLabels.length)
      }
    }
  }

  // 低信頼チェック
  if (
    cellResult.confidence < confidenceThreshold &&
    status !== "no_answer" &&
    status !== "double_mark"
  ) {
    status = "pending"
    score = 0
  }

  // 消し跡として退けたバブルがあるセルは必ず保留にする。
  // 退けた判断は得点を変える（未回答にする／競合を消して正解にする）ので、
  // 人が一度も見ないまま確定させない。
  //
  // 信頼度に頼れないのは、未回答は低信頼チェックの対象外であることと、
  // 信頼度閾値がユーザー操作で0まで下げられることの2点による。
  const hasResidue = Boolean(cellResult.residueChoiceIndices?.length)
  if (hasResidue) {
    status = "pending"
    score = 0
  }

  return {
    label: cropRegionId,
    cropRegionId,
    questionPath: cellResult.questionPath,
    hasResidue,
    status,
    score,
    maxPoints,
    recognizedValues: cellResult.recognizedValues,
  }
}

/** エントリのstatusからサマリーを集計 */
function countSummary(
  allEntries: Map<string, ReevaluatedScoreEntry[]>
): ScoringResultSummary {
  let correct = 0,
    incorrect = 0,
    noAnswer = 0,
    doubleMark = 0,
    partial = 0,
    pending = 0,
    residue = 0

  for (const entries of allEntries.values()) {
    for (const entry of entries) {
      if (entry.hasResidue) residue++
      switch (entry.status) {
        case "correct":
          correct++
          break
        case "incorrect":
          incorrect++
          break
        case "no_answer":
          noAnswer++
          break
        case "double_mark":
          doubleMark++
          break
        case "partial":
          partial++
          break
        case "pending":
          pending++
          break
      }
    }
  }

  return {
    correct,
    incorrect,
    noAnswer,
    doubleMark,
    partial,
    pending,
    residue,
    total: correct + incorrect + noAnswer + doubleMark + partial + pending,
  }
}

/** 塗っていないバブルの水準を推定するのに要る最小のバブル数 */
const MIN_BLANK_SAMPLES = 8

/**
 * 答案群から、塗っていないバブルの塗りつぶし率の水準を推定する
 *
 * 閾値に届かなかったバブルの中央値。1つの行で塗るのは1つか2つなので、閾値より下の
 * バブルの大半は塗っていないバブルで、中央値はその水準になる（薄い塗り・消し跡が
 * 少し混ざっても動かない）。何も刷っていないバブルならほぼ 0、中に数字を刷った
 * バブルなら輪郭と数字の分だけ上がる。
 *
 * @returns バブルが少なすぎるときは 0（0 から測る従来の信頼度）
 */
export function estimateBlankFillRatio(
  sheetResults: OMRSheetResult[],
  areaThreshold: number
): number {
  const belowThreshold = sheetResults
    .filter((sheet) => sheet.success)
    .flatMap((sheet) => sheet.cellResults)
    .flatMap((cell) => cell.bubbleMeasurements ?? [])
    .map((measurement) => measurement.fillRatio)
    .filter((fillRatio) => fillRatio < areaThreshold)
    .sort((ratioA, ratioB) => ratioA - ratioB)
  if (belowThreshold.length < MIN_BLANK_SAMPLES) return 0
  const middle = Math.floor(belowThreshold.length / 2)
  return belowThreshold.length % 2 === 0
    ? (belowThreshold[middle - 1] + belowThreshold[middle]) / 2
    : belowThreshold[middle]
}

/** 塗りつぶし率ヒストグラムのビン設定（1%刻み） */
const FILL_RATIO_OPTIONS = { min: 0, max: 1, bins: 100 }

/**
 * 自動決定を採用する最小の塗りつぶし率の差（0-1）
 *
 * マーク済みと未マークはこれ以上離れる。全員未回答に近い設問構成では
 * 2群が接近するので、算出値を捨てて既定値のままにする。
 */
const MIN_FILL_RATIO_SEPARATION = 0.25

/**
 * 全シートのfillRatio分布から最適なareaThresholdを算出する
 *
 * 全セルの測定値をフラットに収集し、大津法で「マークあり群 / なし群」の境界を求める。
 * 分布を足切りせず全体を使うため、母数が増えても境界が求まる。
 *
 * @returns サンプル不足・2群が離れていない場合は null
 */
export function recommendAreaThreshold(
  sheetResults: OMRSheetResult[]
): number | null {
  const allRatios = sheetResults
    .filter((sheet) => sheet.success)
    .flatMap((sheet) => sheet.cellResults)
    .flatMap((cell) => cell.bubbleMeasurements ?? [])
    .map((measurement) => measurement.fillRatio)

  const otsu = computeOtsuThreshold(allRatios, FILL_RATIO_OPTIONS)
  if (otsu === null || otsu.meanDistance < MIN_FILL_RATIO_SEPARATION) {
    return null
  }

  return Math.round(otsu.threshold * 100) / 100
}

/** 濃さヒストグラムのビン設定（1%刻み） */
const INK_DARKNESS_OPTIONS = { min: 0, max: 1, bins: 100 }

/**
 * 消し跡と見なす濃さの差の下限（0-1）
 *
 * 消し跡と本来のマークはこれ以上離れる。全てが同程度の濃さなら消し跡は
 * 混ざっていないので、棄却を働かせない。
 */
const MIN_INK_DARKNESS_SEPARATION = 0.2

/**
 * 消し跡として退けてよい割合の上限
 *
 * 消し跡は一部の設問にしか出ない。塗られたバブルの多くが「薄い側」に入るなら、
 * それは消し跡ではなく**筆圧の弱い生徒がいる**だけ。そのまま退けると
 * その生徒の解答が丸ごと消えるので、濃さによる棄却自体を諦める。
 *
 * 大津法は必ず2群に割るので、この歯止めが無いと「濃い生徒群 / 薄い生徒群」の
 * 境界を消し跡の境界と取り違える。
 */
const MAX_RESIDUE_RATIO = 0.2

/**
 * 全シートの濃さ分布からマークと見なす濃さの下限を算出する
 *
 * 塗りつぶし率が閾値を超えたバブルだけを母集団とし、大津法で
 * 「本来のマーク群 / 消し跡群」の境界を求める。
 *
 * 濃さを絶対値で決め打ちしないのは、「薄い」が鉛筆とスキャナ次第で変わるため。
 * 固定値にすると、薄いマークを拾えるようにする色しきい値の自動決定と衝突する。
 *
 * @returns サンプル不足・2群が離れていない（＝消し跡が無い）場合は null
 */
export function recommendMinInkDarkness(
  sheetResults: OMRSheetResult[],
  areaThreshold: number
): number | null {
  const inkedDarkness = sheetResults
    .filter((sheet) => sheet.success)
    .flatMap((sheet) => sheet.cellResults)
    .flatMap((cell) => cell.bubbleMeasurements ?? [])
    .filter((measurement) => measurement.fillRatio >= areaThreshold)
    .map((measurement) => measurement.inkDarkness)

  const otsu = computeOtsuThreshold(inkedDarkness, INK_DARKNESS_OPTIONS)
  if (otsu === null || otsu.meanDistance < MIN_INK_DARKNESS_SEPARATION) {
    return null
  }

  // 薄い側が多数派なら消し跡ではなく筆圧の個人差。棄却しない
  const residueCount = inkedDarkness.filter(
    (darkness) => darkness < otsu.threshold
  ).length
  if (residueCount > inkedDarkness.length * MAX_RESIDUE_RATIO) return null

  return otsu.threshold
}
