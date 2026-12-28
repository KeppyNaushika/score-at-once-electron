/**
 * 選択肢ラベルプリセット
 *
 * 共通テストで実際に使用される全パターンを網羅:
 *
 * ■ 数学（数値解答欄）
 *   - 0〜9: 数値解答（全年度共通）
 *   - −: 負の符号（令和7年度〜、符号はマイナスのみ）
 *   - ±: 符号（〜令和6年度の数学①で使用、令和7年度〜廃止）
 *   - a,b,c,d: 文字選択（〜令和6年度の数学②で使用、令和7年度〜廃止）
 *
 * ■ 全科目共通（選択肢番号）
 *   - ①〜⑨: 選択肢番号（4〜9択、科目・問題により異なる）
 *
 * その他汎用プリセット・カスタム入力も対応。解答用紙作成と 03 領域設定の両方の選択肢の記号の
 * 欄がここを見る。
 */
export const CHOICE_LABEL_PRESETS: {
  value: string
  displayName: string
  labels: string[]
  /** 共通テストで使用されるプリセットかどうか */
  isCommonTest?: boolean
}[] = [
  // ── 共通テスト準拠：数学 数値解答欄 ──
  {
    value: "digit",
    displayName: "0〜9（数値解答）",
    labels: ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"],
    isCommonTest: true,
  },
  {
    value: "digit-minus",
    displayName: "0〜9,−（数値+符号）",
    labels: ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "−"],
    isCommonTest: true,
  },
  {
    value: "plus-minus",
    displayName: "+,−（符号）",
    labels: ["+", "−"],
    isCommonTest: true,
  },
  {
    value: "plus-minus-zero",
    displayName: "+,−,0（符号+ゼロ）",
    labels: ["+", "−", "0"],
    isCommonTest: true,
  },
  // ── 共通テスト準拠：全科目 選択肢番号 ──
  {
    value: "circled",
    displayName: "①〜⑨（選択肢番号）",
    labels: ["①", "②", "③", "④", "⑤", "⑥", "⑦", "⑧", "⑨"],
    isCommonTest: true,
  },
  // ── 共通テスト準拠：旧課程・特定科目 ──
  {
    value: "alphabet-lower",
    displayName: "a〜d（数学②〜R6）",
    labels: ["a", "b", "c", "d"],
    isCommonTest: true,
  },
  {
    value: "plus-minus-pm",
    displayName: "+,−,±（数学①〜R6）",
    labels: ["+", "−", "±"],
    isCommonTest: true,
  },
  // ── 汎用プリセット ──
  {
    value: "katakana",
    displayName: "ア〜コ",
    labels: ["ア", "イ", "ウ", "エ", "オ", "カ", "キ", "ク", "ケ", "コ"],
  },
  {
    value: "alphabet-upper",
    displayName: "A〜J",
    labels: ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"],
  },
  {
    value: "number",
    displayName: "1〜10",
    labels: ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"],
  },
  {
    value: "true-false",
    displayName: "正,誤",
    labels: ["正", "誤"],
  },
  {
    value: "maru-batsu",
    displayName: "○,×",
    labels: ["○", "×"],
  },
  {
    value: "custom",
    displayName: "カスタム（コンマ区切り）",
    labels: [],
  },
]

/** 現在のラベルに一致するプリセットを検出 */
export function detectChoiceLabelPreset(labels: string[]): string {
  for (const preset of CHOICE_LABEL_PRESETS) {
    if (preset.value === "custom") continue
    if (
      preset.labels.length >= labels.length &&
      labels.every((label, i) => preset.labels[i] === label)
    ) {
      return preset.value
    }
  }
  return "custom"
}

/** カスタムの選択肢の記号（コンマ区切り）を記号の並びにする。空の記号は捨てる */
export const parseCustomChoiceLabels = (input: string): string[] =>
  input
    .split(",")
    .map((label) => label.trim())
    .filter((label) => label.length > 0)
