"use client"

import type { ComponentProps } from "react"
import { useEffect, useState } from "react"
import { flushSync } from "react-dom"

import { TooltipTrigger } from "@/components/ui/tooltip"

/**
 * 窓から戻ってきたフォーカスでは開かない TooltipTrigger。
 *
 * Dialog・AlertDialog・Popover などは、閉じるとフォーカスを開いたボタンへ戻す。
 * react-aria の Tooltip は「キーボード操作のあとにフォーカスが来た」ら開くので、Esc で
 * 閉じた直後に戻ったフォーカスでも開いてしまう（マウスで開いた窓でも、閉じるのが Esc なら
 * 開く）。いまそのボタンを使ったばかりの人に名前を見せても、画面を隠すだけになる。
 *
 * そこで、開いてよいのを次の2つに限る:
 * - マウスを載せたとき（直前の入力がポインタ）
 * - 利用者がキーでフォーカスを動かしたとき（直前のキーが Tab・矢印・Home・End）
 *
 * また、ツールチップが出ているときの Esc を、ツールチップを閉じるだけで終わらせない。
 * react-aria の Tooltip は開いている間 document の捕獲段で Esc を受けて stopPropagation するので、
 * 窓（Dialog・Popover）の Esc がツールチップを閉じる1回目に食われ、2回押さないと閉じない。
 * そこで、それより先（window の捕獲段）で開いているツールチップを同期して閉じる。閉じると
 * react-aria は document の聞き手を外すので、Esc はそのまま窓へ届き、1回で窓も閉じる。
 * これで Esc は、ツールチップが出ていないときと同じ所へ届く（ツールチップが出ているかどうかで
 * Esc の効き目が変わる方がおかしく、ツールチップは名前を見せる補助なので、閉じるのがツールチップ
 * だけであってほしい所は無い）。日本語入力の変換中の Esc は変換の取り消しなので触らない
 *
 * `ui/tooltip.tsx` は CLI で入れたまま置く（入れ直すと手の直しが消える）ので、ここで外から
 * 足す。ui の `TooltipTrigger` を直接使うことは eslint で止めている。
 * ツールチップの置き方の決まりは docs/coding-style.md の「shadcn の部品に足りないものは
 * 外の部品で足す」にある。
 */
const FOCUS_NAVIGATION_KEYS = new Set([
  "Tab",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Home",
  "End",
])

/** いま開いているツールチップを閉じる関数（Esc で、窓へ届く前に閉じるため） */
const closeOpenTooltipCallbacks = new Set<() => void>()

/** 直前の入力が、開いてよい入力（ポインタか、フォーカスを動かすキー）だったか */
let isLastInputAllowedToOpen = false
let isInputListenerInstalled = false

function recordKeyDown(event: KeyboardEvent) {
  isLastInputAllowedToOpen = FOCUS_NAVIGATION_KEYS.has(event.key)
}

function closeTooltipsBeforeEscapeReachesReactAria(event: KeyboardEvent) {
  if (event.key !== "Escape" || event.isComposing) return
  if (closeOpenTooltipCallbacks.size === 0) return
  // 同期して描き直し、react-aria が document に付けた Esc の聞き手をこのキーが届く前に外させる
  flushSync(() => {
    closeOpenTooltipCallbacks.forEach((closeTooltip) => closeTooltip())
  })
}

function recordPointerInput() {
  isLastInputAllowedToOpen = true
}

function installInputListener() {
  if (isInputListenerInstalled) return
  isInputListenerInstalled = true
  // 捕獲段で聞くのは、窓や一覧の中で stopPropagation されたキーも取りこぼさないため
  document.addEventListener("keydown", recordKeyDown, true)
  // document の捕獲段より先に届く window の捕獲段で聞く
  window.addEventListener(
    "keydown",
    closeTooltipsBeforeEscapeReachesReactAria,
    true
  )
  document.addEventListener("pointermove", recordPointerInput, true)
  document.addEventListener("pointerdown", recordPointerInput, true)
}

export function TooltipTriggerIgnoringRestoredFocus({
  isOpen,
  onOpenChange,
  ...props
}: ComponentProps<typeof TooltipTrigger>) {
  useEffect(installInputListener, [])
  const [isOpenByInput, setIsOpenByInput] = useState(false)
  const isTooltipOpen = isOpen ?? isOpenByInput

  // 開いている間だけ、Esc で閉じる関数を登録する
  useEffect(() => {
    if (!isTooltipOpen) return
    const closeTooltip = () => {
      setIsOpenByInput(false)
      onOpenChange?.(false)
    }
    closeOpenTooltipCallbacks.add(closeTooltip)
    return () => {
      closeOpenTooltipCallbacks.delete(closeTooltip)
    }
  }, [isTooltipOpen, onOpenChange])

  return (
    <TooltipTrigger
      {...props}
      isOpen={isTooltipOpen}
      onOpenChange={(nextIsOpen) => {
        if (nextIsOpen && !isLastInputAllowedToOpen) return
        setIsOpenByInput(nextIsOpen)
        onOpenChange?.(nextIsOpen)
      }}
    />
  )
}
