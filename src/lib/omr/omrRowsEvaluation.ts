/**
 * 完答の枠の判定: マーク欄の行ごとの判定を合わせて、枠1つの判定にする
 *
 * 完答の設問は採点枠1つで表し、その枠がマーク欄の行（ア・イ…）を複数持つ
 * （plans/compound-answer-design.md §3・§5）。行ごとの判定は `evaluateChoiceBubbles` が出し、
 * ここで枠の判定へ合わせる。main の認識と renderer の閾値の再評価が共有する単一実装。
 *
 * 行が1つの枠では、行の判定がそのまま枠の判定になる。
 */

import type { OMRCellResult } from "@/types/omr.types"

/** 行1つ分の判定と、その行の正答 */
export interface OmrRowJudgment {
  /** 行の自動採点結果 */
  autoScoreStatus: NonNullable<OMRCellResult["autoScoreStatus"]>
  /** マークされた選択肢の記号 */
  recognizedValues: string[]
  /** 認識信頼度（0-1） */
  confidence: number
  /** 消し跡として退けた choiceIndex */
  residueChoiceIndices: number[]
  /** この行の正答の記号 */
  correctLabels: string[]
}

/** 枠1つ分の判定 */
export interface OmrRegionJudgment {
  autoScoreStatus: NonNullable<OMRCellResult["autoScoreStatus"]>
  /** 行の順につないだ、マークされた選択肢の記号 */
  recognizedValues: string[]
  /**
   * 行の信頼度の最小値。どれか1行でも低信頼なら枠ごと保留に回すため
   */
  confidence: number
  /**
   * どれか1行でも消し跡を退けたか。退けた判断は得点を変えるので、枠ごと保留にする
   */
  hasResidue: boolean
}

/** 記号の組を、並びに依らない比較用の鍵にする */
const labelSetKey = (labels: string[]): string =>
  JSON.stringify([...labels].sort())

/**
 * 順不同の正誤: 各行でマークされた記号の組の集まりが、各行の正答の組の集まりと
 * 重複も込みで一致するか。正答 ア=1・イ=2 に対し 1・2 も 2・1 も正答、1・1 は誤答
 */
const matchesUnordered = (rows: OmrRowJudgment[]): boolean => {
  const markedKeys = rows.map((row) => labelSetKey(row.recognizedValues)).sort()
  const correctKeys = rows.map((row) => labelSetKey(row.correctLabels)).sort()
  return markedKeys.every(
    (markedKey, index) => markedKey === correctKeys[index]
  )
}

const combineStatus = (
  rows: OmrRowJudgment[],
  unordered: boolean
): OmrRegionJudgment["autoScoreStatus"] => {
  if (rows.some((row) => row.autoScoreStatus === "ambiguous")) {
    return "ambiguous"
  }
  if (rows.every((row) => row.autoScoreStatus === "no_answer")) {
    return "no_answer"
  }
  if (rows.some((row) => row.autoScoreStatus === "no_answer")) {
    return "incorrect"
  }
  const isCorrect = unordered
    ? matchesUnordered(rows)
    : rows.every((row) => row.autoScoreStatus === "correct")
  return isCorrect ? "correct" : "incorrect"
}

/**
 * 行ごとの判定を、枠1つの判定に合わせる
 *
 * - どれか1行でも Wマーク → Wマーク
 * - 全行が無答 → 無答
 * - 一部の行だけ無答 → 誤答
 * - 全行が正答（順不同なら組の集まりが一致）→ 正答、それ以外 → 誤答
 *
 * 行が無い枠は無答にする。順不同は行が2つ以上のときだけ効く
 */
export function combineOmrRows(
  rows: OmrRowJudgment[],
  options: { unordered: boolean }
): OmrRegionJudgment {
  if (rows.length === 0) {
    return {
      autoScoreStatus: "no_answer",
      recognizedValues: [],
      confidence: 0,
      hasResidue: false,
    }
  }
  return {
    autoScoreStatus: combineStatus(rows, options.unordered && rows.length > 1),
    recognizedValues: rows.flatMap((row) => row.recognizedValues),
    confidence: Math.min(...rows.map((row) => row.confidence)),
    hasResidue: rows.some((row) => row.residueChoiceIndices.length > 0),
  }
}
