import { Kbd } from "@/components/ui/kbd"
import { cn } from "@/lib/utils"

type KbdProps = React.ComponentProps<typeof Kbd>

/**
 * 文中に置く小さなキー（10px）。灰色の地に等幅。
 *
 * ui の Kbd（aria-vega 版）は高さ 20px・12px の1種類だけで、文中や行の端に置くと大きい。
 * `ui/kbd.tsx` は CLI で入れたまま置くので、ここで className を足して小さくする
 */
export function TinyKbd({ className, ...props }: KbdProps) {
  return (
    <Kbd
      className={cn(
        "h-auto min-w-0 rounded bg-gray-100 py-0.5 font-mono text-[10px] font-normal text-inherit",
        className
      )}
      {...props}
    />
  )
}

/**
 * 文中に置く小さなキー（10px）に、白地と枠を付けたもの。
 * 色の付いたボタンの上（類型の行など）でも読める
 */
export function TinyOutlinedKbd({ className, ...props }: KbdProps) {
  return (
    <Kbd
      className={cn(
        "h-auto min-w-0 rounded border border-gray-300 bg-white font-mono text-[10px] font-normal text-gray-600",
        className
      )}
      {...props}
    />
  )
}
