/**
 * 文字を打ち込める要素か（input・textarea・contentEditable）。
 *
 * キーボードショートカットは、ここが true の要素に入ったキーを横取りしない。
 * 打った文字や Backspace はその欄のためにあるので、採点キー・削除キーとして
 * 取ると、入力が黙って消えたり、選んでいた枠や描画まで消えたりする。
 */
export function isTextEntryTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  )
}

/**
 * そのキーが、文字を打ち込める欄へ向けて打たれたか。
 *
 * `event.target` だけでは足りない。react-aria の Autocomplete（Combobox の絞り込み欄など）は、
 * 候補を矢印キーで移れるよう、入力欄で受けたキーを候補の一覧の要素へ**送り直す**。送り直された
 * キーの target は一覧の要素だが、フォーカスは入力欄に残っている。target だけを見ると、
 * 絞り込み欄に打った「e」が入力欄の外のキーに見え、採点キーとして取って文字まで止めてしまう
 * （実測: 07 の受験者の切り替えで、打った文字が欄に入らなかった）。
 */
export function isKeyForTextEntry(event: KeyboardEvent): boolean {
  return (
    isTextEntryTarget(event.target) || isTextEntryTarget(document.activeElement)
  )
}
