/**
 * マーク欄の1行に置ける選択肢の数の範囲
 *
 * 上限は共通テストの数値の解答欄の最大（−・±・0〜9 の12個）。解答用紙作成と 03 領域設定の
 * 両方の入力がここを見る（plans/compound-answer-design.md §7-1-1）
 */
export const MIN_OMR_CHOICES = 2
export const MAX_OMR_CHOICES = 12

/** 打たれた選択肢の数を範囲に収める。数にならなければ fallback */
export const clampOmrChoiceCount = (
  requested: number,
  fallback: number
): number =>
  Number.isFinite(requested) && requested > 0
    ? Math.max(
        MIN_OMR_CHOICES,
        Math.min(MAX_OMR_CHOICES, Math.trunc(requested))
      )
    : fallback
