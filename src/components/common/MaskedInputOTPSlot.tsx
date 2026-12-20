"use client"

import { OTPInputContext } from "input-otp"
import { useContext, useMemo } from "react"

import { InputOTPSlot } from "@/components/ui/input-otp"

/** 入力済みの桁に代わりに描く伏せ字 */
const MASK_CHARACTER = "●"

/**
 * 入った文字の代わりに ● を描く InputOTPSlot（パスコードの欄）。
 *
 * `-webkit-text-security` で伏せる書き方は Chrome 系でしか効かない。
 * `ui/input-otp.tsx` は CLI で入れたまま置くので、ui の InputOTPSlot へ渡す文脈（OTPInputContext）の
 * 各桁の文字だけを ● に差し替える。見た目・キャレットの表示は ui の InputOTPSlot のまま。
 * 文字を受けるのは input-otp が重ねる透明な input なので、貼り付け・Backspace の動きは変わらない
 */
export function MaskedInputOTPSlot(
  props: React.ComponentProps<typeof InputOTPSlot>
) {
  const inputOTPContext = useContext(OTPInputContext)
  const maskedInputOTPContext = useMemo(
    () => ({
      ...inputOTPContext,
      slots: inputOTPContext.slots.map((slot) => ({
        ...slot,
        char: slot.char === null ? null : MASK_CHARACTER,
      })),
    }),
    [inputOTPContext]
  )

  return (
    <OTPInputContext.Provider value={maskedInputOTPContext}>
      <InputOTPSlot {...props} />
    </OTPInputContext.Provider>
  )
}
