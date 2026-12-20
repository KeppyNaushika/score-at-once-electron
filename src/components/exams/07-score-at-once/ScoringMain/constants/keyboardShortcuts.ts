import { SHORTCUT_CATEGORIES } from "@/lib/shortcutCatalog"

/**
 * 採点画面の「キーボード」一覧に出す項目。
 *
 * ここにはコマンドの並びだけを置き、**キーは書かない**。表示のたびに実際の割り当て
 * （利用者の設定を反映したもの）から引く。キーを書き写すと、設定で変えたキーや
 * 既定の変更が一覧にだけ反映されない。並びは設定画面の分類をそのまま使う。
 */
export interface KeyboardHelpSection {
  title: string
  commandIds: readonly string[]
  /** 数字キーで部分点の入力を始めることを1行にまとめて添える */
  showPartialScoreStart?: boolean
  /** 選択の場面の数字キー（1〜9）を1行にまとめて添える */
  showChoiceSelect?: boolean
}

export const KEYBOARD_HELP_SECTIONS: readonly KeyboardHelpSection[] = [
  {
    title: SHORTCUT_CATEGORIES.scoring.label,
    commandIds: SHORTCUT_CATEGORIES.scoring.keys,
  },
  {
    title: SHORTCUT_CATEGORIES.navigation.label,
    commandIds: SHORTCUT_CATEGORIES.navigation.keys,
  },
  {
    title: SHORTCUT_CATEGORIES.filter.label,
    commandIds: SHORTCUT_CATEGORIES.filter.keys,
  },
  {
    title: SHORTCUT_CATEGORIES.view.label,
    commandIds: SHORTCUT_CATEGORIES.view.keys,
  },
  {
    title: SHORTCUT_CATEGORIES.tool.label,
    commandIds: SHORTCUT_CATEGORIES.tool.keys,
  },
  // 選択の場面（採点項目のチェックで Space から入る）。数字は1行にまとめる
  {
    title: SHORTCUT_CATEGORIES.choice.label,
    commandIds: [
      "choice.open",
      "choice.other",
      "choice.confirm",
      "choice.prev",
      "choice.next",
      "choice.exit",
    ],
    showChoiceSelect: true,
  },
  // 数字の1つずつは並べても読まれないので、入力欄の出入りと、
  // 数字キーで入力を始めること（1行にまとめる）だけを出す
  {
    title: SHORTCUT_CATEGORIES.modal.label,
    commandIds: ["modal.backspace", "modal.cancel"],
    showPartialScoreStart: true,
  },
]

/**
 * 「8. 採点確定」の「キーボード」一覧に出す項目。
 *
 * 08 は 07 と同じ割り当てで、効くコマンドだけが少ない（`useFinalizeShortcuts` と
 * `SelectedCellDetail` が登録するもの）。効かないキー（未採点・フィルタの切り替え・
 * 表示・注釈ツール・選択の場面）を載せると、押しても何も起きないキーを案内してしまう。
 * 08 にコマンドを足したり外したりしたら、ここも合わせる。
 */
export const FINALIZE_KEYBOARD_HELP_SECTIONS: readonly KeyboardHelpSection[] = [
  // 判定キーは 07 の採点キーと同じ。押すとその判定で確定する
  {
    title: "確定",
    commandIds: [
      "scoring.correct",
      "scoring.partial",
      "scoring.pending",
      "scoring.incorrect",
      "scoring.noAnswer",
      "scoring.doubleMark",
      "scoring.comment",
    ],
  },
  {
    title: SHORTCUT_CATEGORIES.navigation.label,
    commandIds: [
      "navigation.nextQuestionArrow",
      "navigation.prevQuestionArrow",
      "navigation.nextQuestion",
      "navigation.prevQuestion",
      "navigation.moveUp",
      "navigation.moveLeft",
      "navigation.moveDown",
      "navigation.moveRight",
      "selection.selectAll",
      "navigation.zoomIn",
      "navigation.zoomOut",
      "navigation.resetZoom",
    ],
  },
  {
    title: SHORTCUT_CATEGORIES.filter.label,
    commandIds: ["filter.refresh"],
  },
  {
    title: SHORTCUT_CATEGORIES.modal.label,
    commandIds: ["modal.backspace", "modal.cancel"],
    showPartialScoreStart: true,
  },
]
