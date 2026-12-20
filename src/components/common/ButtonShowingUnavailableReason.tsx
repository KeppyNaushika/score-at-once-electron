"use client"

import type { ComponentProps } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

/**
 * 今は使えないとき、押すと toast でその理由を出すボタン。
 *
 * react-aria の Button は `isDisabled` にするとフォーカスも押下も受けないので、押せない理由を
 * ボタンの上に出す手段がツールチップしか残らない。ツールチップはタッチでは開かず、無効の
 * ボタンにはキーボードでも届かない。そこで、使えないときもボタンは押せるまま見た目だけ
 * 控えめにし（`aria-disabled` で使えないことは読み上げにも伝わる）、押したら理由を出す。
 * 決まりは docs/coding-style.md の「shadcn の部品に足りないものは外の部品で足す」にある。
 */
export function ButtonShowingUnavailableReason({
  unavailableReason,
  onPress,
  className,
  ...props
}: Omit<ComponentProps<typeof Button>, "isDisabled" | "className"> & {
  /** 使えない理由。null なら普通のボタン */
  unavailableReason: string | null
  className?: string
}) {
  const isUnavailable = unavailableReason !== null
  return (
    <Button
      {...props}
      aria-disabled={isUnavailable || undefined}
      className={cn(
        isUnavailable && "cursor-not-allowed opacity-50",
        className
      )}
      onPress={(event) => {
        if (isUnavailable) {
          toast.info(unavailableReason)
          return
        }
        onPress?.(event)
      }}
    />
  )
}
