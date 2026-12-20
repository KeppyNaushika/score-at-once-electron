import { useEffect, useRef } from "react"

/**
 * Dialog / Popover を開いたときに、指定の input へ確定的にフォーカスを当てる。
 *
 * react-aria の Dialog（と role="dialog" になる Popover）は、開いた直後の effect で
 * 中にフォーカスが無ければ自分自身（箱）にフォーカスを当てる。中の要素に
 * フォーカスがあればそれを奪わない。そこで開いた直後の effect で input に当てれば、
 * 箱へのフォーカスより後か前かに関わらず input に残る。
 *
 * `autoFocus` 属性だけに頼ると、閉じるアニメーションの最中に開き直したとき
 * （中身がマウントされたまま）に当て直されない（issue #916 の取りこぼしと同じ形）。
 * open の変化で当て直してこれを防ぐ。
 *
 * 返り値の `inputRef` を対象 input に渡して使う。
 */
export function useDialogAutoFocus(open: boolean) {
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) {
      inputRef.current?.focus()
    }
  }, [open])

  return { inputRef }
}
