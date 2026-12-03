/**
 * 一括採点画面のデフォルトキーバインディング定義
 *
 * - VSCodeライクなコマンドID方式を採用
 * - 設定画面からカスタマイズ可能
 * - ユーザー設定はDBに保存される
 */

import type { KeyBinding } from "@/types/keyBinding.types"
import type { ScoringStatus } from "@/types/scoringStatus.types"

/**
 * 部分点の入力欄（モーダル）を開いている間だけ効くコマンドの既定。
 *
 * ここに置いたコマンドが「入力欄の中だけ」の場面になる（`keySceneOf`）。場面は
 * 名前の付け方からは推し量らない。
 */
const PARTIAL_INPUT_KEYBINDINGS: KeyBinding = {
  // 注: 確定キー(f/j)は採点コマンドと共通（BOTH_SCENE_COMMANDS）
  "modal.cancel": "Escape",
  "modal.backspace": "Backspace",

  // 数字入力（モーダル内）
  "modal.input0": "0",
  "modal.input1": "1",
  "modal.input2": "2",
  "modal.input3": "3",
  "modal.input4": "4",
  "modal.input5": "5",
  "modal.input6": "6",
  "modal.input7": "7",
  "modal.input8": "8",
  "modal.input9": "9",
  "modal.inputDot": ".",
}

/**
 * 選択の場面（docs/vlm-grading-design.md §11-4）の間だけ効くコマンドの既定。
 *
 * 採点中は英字26字と数字がすべて埋まっているので、Space（`choice.open`）で場面を
 * 切り替えて数字・Enter・↑↓・Esc を使う。ルーブリック採点では項目を当てる・外す、
 * AI の問いかけでは選択肢を選ぶのに使う（どちらも同じ場面）。
 *
 * AI の問いかけでは数字を番号に使わず、↑↓ で選択肢を選ぶ（数字は部分点。
 * `CHOICE_SCENE_SCORING_COMMANDS`）。Enter は焦点のある選択肢で確定する。問いかけの移り（次へ・戻る）は Ctrl/⌘ を
 * 足した Enter にする。「その他」の欄の中では素の Enter を日本語入力の変換の確定に
 * 残すので、欄の中でも外でも同じ Ctrl/⌘+Enter で次へ進めるようにしてある
 * （⌘ は `normalizeKey` が Ctrl と同じ綴りにする）。問いかけの移りは場面の外でも効く
 * （`QUESTIONING_MOVE_COMMANDS`）。
 */
const CHOICE_SCENE_KEYBINDINGS: KeyBinding = {
  "choice.select1": "1",
  "choice.select2": "2",
  "choice.select3": "3",
  "choice.select4": "4",
  "choice.select5": "5",
  "choice.select6": "6",
  "choice.select7": "7",
  "choice.select8": "8",
  "choice.select9": "9",
  "choice.other": "0",
  "choice.confirm": "Enter",
  "choice.prev": "ArrowUp",
  "choice.next": "ArrowDown",
  "choice.nextQuestion": "Ctrl+Enter",
  "choice.prevQuestion": "Ctrl+Shift+Enter",
  "choice.prevAnswer": "ArrowLeft",
  "choice.nextAnswer": "ArrowRight",
  "choice.exit": "Escape",
}

/**
 * 入力欄の中でも外でも効くコマンド。部分点・保留は、入力欄の外では採点、
 * 中では入力した部分点の確定キーになる。
 */
const BOTH_SCENE_COMMANDS: ReadonlySet<string> = new Set([
  "scoring.partial",
  "scoring.pending",
])

/**
 * 選択の場面の中でも効かせてよい採点キー（英字の採点状態と、数字で部分点の入力を始めるキー）。
 *
 * AI の問いかけでは、提案に無い扱いの答案を、選択肢を選ばずに採点キーで採点する
 * （docs/vlm-grading-design.md §3-5・§11-4）。選択肢は ↑↓ で選ぶので、数字は部分点に使う。
 * 選択の場面で効かせるかは、登録ごとに `scene: "choice"` で選ぶ
 */
const CHOICE_SCENE_SCORING_COMMANDS: ReadonlySet<string> = new Set([
  "scoring.unscored",
  "scoring.correct",
  "scoring.partial",
  "scoring.pending",
  "scoring.incorrect",
  "scoring.noAnswer",
  "scoring.doubleMark",
  "scoring.openPartialWith0",
  "scoring.openPartialWith1",
  "scoring.openPartialWith2",
  "scoring.openPartialWith3",
  "scoring.openPartialWith4",
  "scoring.openPartialWith5",
  "scoring.openPartialWith6",
  "scoring.openPartialWith7",
  "scoring.openPartialWith8",
  "scoring.openPartialWith9",
  "scoring.openPartialWithDot",
])

/**
 * 選択の場面で数字を選択肢の番号に使うコマンド（ルーブリックの項目の当て外し・重なった助言の
 * 問いかけ）と、数字で部分点の入力を始めるコマンド（AI の問いかけ）。
 *
 * どちらも選択の場面で効くが、数字を番号に使う画面（一覧表示・個別表示のルーブリックのパネル）と
 * 部分点に使う画面（AI採点モードの問いかけ）は同時に開かず、AI の問いかけは番号のコマンドを
 * 効かせない（`useChoiceScene` の `usesNumberKeys: false`）ので、同じキーでよい
 */
const CHOICE_NUMBER_COMMANDS: ReadonlySet<string> = new Set([
  "choice.select1",
  "choice.select2",
  "choice.select3",
  "choice.select4",
  "choice.select5",
  "choice.select6",
  "choice.select7",
  "choice.select8",
  "choice.select9",
  "choice.other",
])
/**
 * 問いかけの「次へ」「戻る」（docs/vlm-grading-design.md §3-5・§11-4）。AI採点の問いかけのタブを
 * 開いている間は、選択の場面に入っていなくても（Esc で抜けていても）、「その他」の欄の中でも、
 * 自分で採点の最中でも効かせる。そのための登録は `scene: "questioning"` で選ぶ
 * （ダイアログ・部分点の入力欄を開いている間は効かない）
 */
const QUESTIONING_MOVE_COMMANDS: ReadonlySet<string> = new Set([
  "choice.nextQuestion",
  "choice.prevQuestion",
])
/**
 * 選択の場面の中でも効かせてよい移動・選択のキー（設問の移動、一覧の移動、全選択）。
 *
 * AI の問いかけのタブを開いている間は選択の場面に入っているので、採点中の場面だけに置くと
 * 設問も答案も移れず、まとめて選べなくなる。既定のキー（Shift+A/D・WASD・Ctrl/⌘+A）は
 * 選択の場面のキー（数字・Enter・矢印・Esc）とは重ならない。
 * 選択の場面で効かせるかは、登録ごとに `scene: "choice"` で選ぶ
 */
const CHOICE_SCENE_NAVIGATION_COMMANDS: ReadonlySet<string> = new Set([
  "navigation.nextQuestion",
  "navigation.prevQuestion",
  "navigation.moveUp",
  "navigation.moveLeft",
  "navigation.moveDown",
  "navigation.moveRight",
  "selection.selectAll",
])
const isPartialStartCommand = (commandId: string) =>
  commandId.startsWith("scoring.openPartialWith")

export const DEFAULT_KEYBINDINGS: KeyBinding = {
  // ============================================
  // 採点 (Scoring)
  // 答案の採点状態を設定
  // ============================================
  "scoring.unscored": "q",
  "scoring.correct": "e",
  "scoring.partial": "f", // モーダル内でも確定キーとして機能
  "scoring.pending": "j", // モーダル内でも確定キーとして機能
  "scoring.incorrect": "o",
  "scoring.noAnswer": "p",
  // 使う場面が少ないので、描画の文字ツール（t）とは重ねない。重ねると
  // キーボード操作モードの個別表示で、文字ツールのつもりの t がWマークに取られる
  "scoring.doubleMark": "u",
  // 覚え書き（サイドパネルの入力欄へ入る）。判定キー f/j の隣で、
  // 打ち終えたら Esc（捨てる）か ⌘/Ctrl+Enter（残す）で採点へ戻る
  "scoring.comment": "k",

  // ============================================
  // ナビゲーション (Navigation)
  // 設問・生徒の移動、ズーム操作
  // ============================================
  // 矢印キー
  "navigation.nextQuestionArrow": "ArrowRight",
  "navigation.prevQuestionArrow": "ArrowLeft",
  "navigation.nextStudentArrow": "ArrowDown",
  "navigation.prevStudentArrow": "ArrowUp",

  // Shift + A/D（設問切り替え）
  "navigation.nextQuestion": "Shift+d",
  "navigation.prevQuestion": "Shift+a",

  // WASD（グリッド移動）
  "navigation.moveUp": "w",
  "navigation.moveLeft": "a",
  "navigation.moveDown": "s",
  "navigation.moveRight": "d",

  // ズーム
  "navigation.zoomIn": "=",
  "navigation.zoomOut": "-",
  // 0 は採点中（答案を選んでいる間）は部分点の入力（scoring.openPartialWith0）が
  // 取るので、ズームを戻すのには届かない。数字とは離して z（Zoom）にする
  "navigation.resetZoom": "z",

  // ============================================
  // フィルタ (Filter)
  // 採点状態による絞り込み
  // ============================================
  // Alt + 採点キー
  "filter.toggleUnscored": "Alt+q",
  "filter.toggleCorrect": "Alt+e",
  "filter.togglePartial": "Alt+f",
  "filter.togglePending": "Alt+j",
  "filter.toggleIncorrect": "Alt+o",
  "filter.toggleNoAnswer": "Alt+p",
  "filter.toggleDoubleMark": "Alt+u",

  // 更新
  "filter.refresh": "r",

  // ============================================
  // 選択 (Selection)
  // 答案の選択操作
  // ============================================
  "selection.selectAll": "Ctrl+a",

  // ============================================
  // 表示 (View)
  // 表示モードの切り替え
  // ============================================
  "view.toggleStudentNames": "n",
  "view.toggleViewMode": "v",
  "view.fullView": "m", // 全体表示（個別モード）
  "view.questionView": "c", // 設問表示（個別モード）
  "view.toggleMasterAnswer": "x", // 模範解答表示切り替え（個別モード）

  // ============================================
  // 部分点モーダルオープン (Scoring - Partial Modal)
  // 数字キーでモーダルを開いて入力開始
  // ============================================
  "scoring.openPartialWith0": "0",
  "scoring.openPartialWith1": "1",
  "scoring.openPartialWith2": "2",
  "scoring.openPartialWith3": "3",
  "scoring.openPartialWith4": "4",
  "scoring.openPartialWith5": "5",
  "scoring.openPartialWith6": "6",
  "scoring.openPartialWith7": "7",
  "scoring.openPartialWith8": "8",
  "scoring.openPartialWith9": "9",
  "scoring.openPartialWithDot": ".",

  // ============================================
  // 描画ツール (Drawing Tools)
  // アノテーション用ツール選択
  // ============================================
  "tool.hand": "h",
  "tool.select": "g",
  "tool.text": "t",
  "tool.line": "l",
  "tool.rectangle": "b",
  "tool.ellipse": "y",

  // ============================================
  // AI採点 (AI Grading) — 実験的機能。同意した利用者の「AI採点」モードでだけ効く
  // ============================================
  // AI の判定の絞り込み（自分の採点の絞り込みと同じ文字に Opt+Shift）
  "aiGrading.filterUnscored": "Alt+Shift+q",
  "aiGrading.filterCorrect": "Alt+Shift+e",
  "aiGrading.filterPartial": "Alt+Shift+f",
  "aiGrading.filterPending": "Alt+Shift+j",
  "aiGrading.filterIncorrect": "Alt+Shift+o",
  "aiGrading.filterNoAnswer": "Alt+Shift+p",
  "aiGrading.filterDoubleMark": "Alt+Shift+u",

  // ============================================
  // 選択の場面 (Choice)
  // 採点中に Space で入り、数字で選ぶ（ルーブリックの項目・AI の問いかけ）
  // ============================================
  "choice.open": "Space",
  ...CHOICE_SCENE_KEYBINDINGS,

  // ============================================
  // モーダル (Modal)
  // 部分点入力モーダル内の操作
  // ============================================
  ...PARTIAL_INPUT_KEYBINDINGS,
}

/**
 * コマンドが効く場面。
 *
 * - `partialInput`: 部分点の入力欄（モーダル）を開いている間だけ
 * - `scoring`: 入力欄を開いていない採点中だけ（文字の入力中・書き込み中・選択の場面も除く）
 * - `both`: どちらでも（`BOTH_SCENE_COMMANDS`）
 * - `choice`: 選択の場面の間だけ（`CHOICE_SCENE_KEYBINDINGS`）
 * - `questioning`: 問いかけのタブを開いている間、入力欄の中でも外でも、選択の場面の中でも外でも
 *   （ダイアログ・部分点の入力欄を除く）。問いかけの移りの登録だけが選ぶ（`QUESTIONING_MOVE_COMMANDS`）。
 *   どのコマンドもこれを既定の場面には持たない
 *
 * 採点画面の when 句（`sceneWhen`）と、設定画面の重なりの判定（`canShareKey`）は
 * どちらもここから導く。場面を変えるときは、既定の置き場所を変える。
 */
export type KeyScene =
  "partialInput" | "scoring" | "both" | "choice" | "questioning"

/** 1回の登録が効く場面（`both` のコマンドは、登録ごとにどちらかを選ぶ） */
type RegistrationScene = Exclude<KeyScene, "both">

/** そのコマンドが効く場面 */
export function keySceneOf(commandId: string): KeyScene {
  if (BOTH_SCENE_COMMANDS.has(commandId)) return "both"
  if (commandId in CHOICE_SCENE_KEYBINDINGS) return "choice"
  return commandId in PARTIAL_INPUT_KEYBINDINGS ? "partialInput" : "scoring"
}

/**
 * 場面ごとの when 句の土台。
 *
 * 採点中と選択の場面は `choiceSceneOpen` で分ける（同じ数字・矢印を使うため）。
 * 部分点の入力欄は `modalOpen` を立てるので、選択の場面とも重ならない
 */
const SCENE_WHEN: Record<RegistrationScene, string> = {
  scoring: "!inputFocus && !modalOpen && !textEditorActive && !choiceSceneOpen",
  partialInput: "partialScoreModalOpen",
  choice: "choiceSceneOpen && !inputFocus && !modalOpen && !textEditorActive",
  questioning: "!modalOpen && !textEditorActive",
}

/** 場面が実際に効く範囲（`both` は入力欄の中と外の両方） */
const SCENE_EXTENT: Record<KeyScene, readonly RegistrationScene[]> = {
  scoring: ["scoring"],
  partialInput: ["partialInput"],
  both: ["scoring", "partialInput"],
  choice: ["choice"],
  questioning: ["questioning"],
}

/**
 * そのコマンドを登録できる場面。効く場面（`keySceneOf`）に、選択の場面でも効かせてよい
 * 採点キー・移動のキー（`CHOICE_SCENE_SCORING_COMMANDS`・`CHOICE_SCENE_NAVIGATION_COMMANDS`）なら
 * 選択の場面を、問いかけの移り
 * （`QUESTIONING_MOVE_COMMANDS`）なら問いかけの場面を足す
 */
function registrableScenesOf(commandId: string): readonly RegistrationScene[] {
  const extent = SCENE_EXTENT[keySceneOf(commandId)]
  if (
    CHOICE_SCENE_SCORING_COMMANDS.has(commandId) ||
    CHOICE_SCENE_NAVIGATION_COMMANDS.has(commandId)
  ) {
    return [...extent, "choice"]
  }
  if (QUESTIONING_MOVE_COMMANDS.has(commandId)) {
    return [...extent, "questioning"]
  }
  return extent
}

/**
 * 重なりの判定で見る場面。問いかけの場面は、採点中・選択の場面の両方にまたがって効くので、
 * その2つとも重なるものとして数える
 */
function overlappingScenesOf(commandId: string): readonly RegistrationScene[] {
  return registrableScenesOf(commandId).flatMap((scene): RegistrationScene[] =>
    scene === "questioning" ? ["questioning", "scoring", "choice"] : [scene]
  )
}

/**
 * コマンドの when 句。効く場面の土台に、登録ごとの条件を `&&` でつなぐ。
 *
 * `both` のコマンドは同じ id を2回登録するので、登録ごとに `scene` を渡す。
 * 選択の場面でも効かせてよい採点キーは、選択の場面の登録だけ `scene: "choice"` を渡す。
 * 場面の違う登録（入力欄の中だけのコマンドを採点中に登録する等）は誤りとして投げる。
 *
 * @param condition 場面に加える条件（例: `hasSelectedAnswers`）
 */
export function sceneWhen(
  commandId: string,
  { scene, condition }: { scene?: RegistrationScene; condition?: string } = {}
): string {
  const commandScene = keySceneOf(commandId)
  const registrationScene = scene ?? commandScene
  if (registrationScene === "both") {
    throw new Error(
      `${commandId} は入力欄の中でも外でも効くので、登録ごとに場面を渡してください`
    )
  }
  if (!registrableScenesOf(commandId).includes(registrationScene)) {
    throw new Error(
      `${commandId} は ${commandScene} の場面のコマンドで、${registrationScene} には登録できません`
    )
  }
  const sceneCondition = SCENE_WHEN[registrationScene]
  return condition ? `${sceneCondition} && ${condition}` : sceneCondition
}

/**
 * 2つのコマンドに同じキーを割り当ててよいか。
 *
 * 効く場面が重ならない組（部分点の入力欄の中だけ／外だけ／選択の場面だけ）なら同じキーでよい
 * （既定でも modal.input1・scoring.openPartialWith1・choice.select1 は同じ 1）。
 * 選択の場面でも効かせてよい採点キーは、選択の場面のキーとも重ねない（ただし数字の番号と
 * 部分点の入力の開始は、使う画面が分かれているので重ねてよい。`CHOICE_NUMBER_COMMANDS`）。
 * それ以外は、同じ場面で when 句の && の数と登録順で片方だけが勝ち、
 * もう片方が黙って効かなくなるので重ねない。
 */
export function canShareKey(commandIdA: string, commandIdB: string): boolean {
  if (
    (CHOICE_NUMBER_COMMANDS.has(commandIdA) &&
      isPartialStartCommand(commandIdB)) ||
    (CHOICE_NUMBER_COMMANDS.has(commandIdB) &&
      isPartialStartCommand(commandIdA))
  ) {
    return true
  }
  const extentB = overlappingScenesOf(commandIdB)
  return overlappingScenesOf(commandIdA).every(
    (scene) => !extentB.includes(scene)
  )
}

/** `key` を、`commandId` と重ねられないほかのコマンドが使っていれば、そのコマンド */
export function findConflictingCommand(
  bindings: KeyBinding,
  commandId: string,
  key: string
): string | undefined {
  return Object.entries(bindings).find(
    ([otherCommandId, boundKey]) =>
      otherCommandId !== commandId &&
      boundKey === key &&
      !canShareKey(commandId, otherCommandId)
  )?.[0]
}

/**
 * 保存済みの割り当てを既定に重ねる。
 *
 * 行を持つのは利用者が直したコマンドだけで、無いコマンドには既定が効く。
 * 採点画面（`ShortcutProvider`）と設定画面（`useKeyboardSettings`）は**必ずこれを通す**。
 * 片方だけ別の重ね方をすると、画面に出るキーと実際に効くキーが食い違う。
 */
export function resolveKeyBindings(stored: KeyBinding | undefined): KeyBinding {
  return { ...DEFAULT_KEYBINDINGS, ...stored }
}

/**
 * 採点状態ごとのコマンド名の部分（`scoring.<これ>` / `filter.toggle<先頭を大文字>`）。
 * 採点状態は `no_answer` / `double_mark` と下線区切りだが、コマンド名は
 * `noAnswer` / `doubleMark` なので、状態の文字列から組み立てると外れる
 * （Wマークのボタンにキーが出ず「?」になっていた）。
 */
const STATUS_COMMAND_NAMES: Record<ScoringStatus, string> = {
  unscored: "unscored",
  correct: "correct",
  partial: "partial",
  pending: "pending",
  incorrect: "incorrect",
  no_answer: "noAnswer",
  double_mark: "doubleMark",
  evaluated: "evaluated",
}

/** その採点状態にするコマンド（例: `double_mark` → `scoring.doubleMark`） */
export function scoringCommandIdOf(status: ScoringStatus): string {
  return `scoring.${STATUS_COMMAND_NAMES[status]}`
}

/** その採点状態のフィルタを切り替えるコマンド（例: `no_answer` → `filter.toggleNoAnswer`） */
export function filterCommandIdOf(status: ScoringStatus): string {
  const name = STATUS_COMMAND_NAMES[status]
  return `filter.toggle${name.charAt(0).toUpperCase()}${name.slice(1)}`
}

/**
 * AI採点モードで、AI の判定の状態のフィルタを切り替えるコマンド
 * （例: `no_answer` → `aiGrading.filterNoAnswer`）
 */
export function aiFilterCommandIdOf(status: ScoringStatus): string {
  const name = STATUS_COMMAND_NAMES[status]
  return `aiGrading.filter${name.charAt(0).toUpperCase()}${name.slice(1)}`
}
