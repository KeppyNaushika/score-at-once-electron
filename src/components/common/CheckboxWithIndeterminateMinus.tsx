"use client"

import { MinusIcon } from "lucide-react"
import { type CheckboxProps, composeRenderProps } from "react-aria-components"

import { Checkbox } from "@/components/ui/checkbox"
import { cn } from "@/lib/utils"

/**
 * 一部だけ選んでいる（indeterminate）ときに、色付きの箱へ横棒（−）を描く Checkbox。
 *
 * shadcn の Checkbox は、どの型（new-york・vega・nova）でも土台（Radix・Base UI・
 * react-aria）でも、一部だけのときに色の無い箱へ ✓ を描く。全部選んだときと見分けにくい。
 * 横棒を足す提案は shadcn に何度も出たが入っていない（#2542・#3270・#3432・#8042・#9373）。
 *
 * `ui/checkbox.tsx` は CLI で入れたまま置く（入れ直すと手の直しが消える）ので、ここで外から足す:
 * - 一部だけのときは、ui が描く ✓ の印（`data-slot="checkbox-indicator"`）を隠し、横棒を描く
 * - 箱の色は、選んでいるときと同じ primary にする
 *
 * `isIndeterminate` を渡す Checkbox（全選択の見出しなど）は必ずこれを使う。
 * ui の Checkbox へ直接 `isIndeterminate` を渡すことは eslint で止めている。
 */
export function CheckboxWithIndeterminateMinus({
  className,
  children,
  ...props
}: Omit<CheckboxProps, "className"> & { className?: string }) {
  return (
    <Checkbox
      className={cn(
        "data-indeterminate:border-primary data-indeterminate:bg-primary data-indeterminate:text-primary-foreground data-indeterminate:*:data-[slot=checkbox-indicator]:hidden dark:data-indeterminate:bg-primary",
        className
      )}
      {...props}
    >
      {composeRenderProps(children, (children, { isIndeterminate }) => (
        <>
          {isIndeterminate && <MinusIcon className="size-3.5" />}
          {children}
        </>
      ))}
    </Checkbox>
  )
}
