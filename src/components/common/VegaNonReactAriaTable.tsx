import * as React from "react"

import { cn } from "@/lib/utils"

/*
 * vega の見た目を付けた、素の HTML の表（`<table>`・`<tr>`・`<td>`）。
 *
 * `@/components/ui/table` は shadcn の aria-vega 版で、react-aria の Table（支援技術には
 * `role="grid"` として伝わり、矢印キーでマスを移る操作の部品）になっている。この
 * アプリの表はそれに合わないので、表はすべてこちらを使う。実測した理由:
 *
 * - マスの中の入力欄で ← → を押すと、文字の間を動かずにフォーカスがマスへ移る
 * - 300 行 × 20 列で描画がおよそ 10 倍遅い
 * - 行をまたぐマス（`rowSpan`）が無く、行やマスのドラッグに dnd-kit を使えない
 *
 * 見た目のクラスは shadcn の radix-vega 版の表と同じ（名前に radix とあるが Radix は
 * 使っていない）。`ui/table.tsx` は CLI が入れるものと食い違わないよう aria-vega 版の
 * まま置いてある。キーボードで行を移る一覧が本当に要る画面だけ、そちらを使う。
 *
 * 旧 `ui/table` から引き継いだものが2つある:
 * - 包む箱は縦横どちらにもスクロールする（`overflow-auto`）。見出しを固定する表が頼る
 * - 箱へ当てる `wrapperClassName`
 */

interface VegaNonReactAriaTableProps extends React.ComponentProps<"table"> {
  /** 表を包むスクロールの箱へ当てるクラス */
  wrapperClassName?: string
}

function VegaNonReactAriaTable({
  className,
  wrapperClassName,
  ...props
}: VegaNonReactAriaTableProps) {
  return (
    <div
      data-slot="table-container"
      className={cn("relative w-full overflow-auto", wrapperClassName)}
    >
      <table
        data-slot="table"
        className={cn("w-full caption-bottom text-sm", className)}
        {...props}
      />
    </div>
  )
}

function VegaNonReactAriaTableHeader({
  className,
  ...props
}: React.ComponentProps<"thead">) {
  return (
    <thead
      data-slot="table-header"
      className={cn("[&_tr]:border-b", className)}
      {...props}
    />
  )
}

function VegaNonReactAriaTableBody({
  className,
  ...props
}: React.ComponentProps<"tbody">) {
  return (
    <tbody
      data-slot="table-body"
      className={cn("[&_tr:last-child]:border-0", className)}
      {...props}
    />
  )
}

function VegaNonReactAriaTableFooter({
  className,
  ...props
}: React.ComponentProps<"tfoot">) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn(
        "border-t bg-muted/50 font-medium [&>tr]:last:border-b-0",
        className
      )}
      {...props}
    />
  )
}

function VegaNonReactAriaTableRow({
  className,
  ...props
}: React.ComponentProps<"tr">) {
  return (
    <tr
      data-slot="table-row"
      className={cn(
        "border-b transition-colors hover:bg-muted/50 has-aria-expanded:bg-muted/50 data-[state=selected]:bg-muted",
        className
      )}
      {...props}
    />
  )
}

// Checkbox だけのマスは右の余白を詰める。react-aria の Checkbox は `role` を持たず
// `data-slot="checkbox"` で見分けるので、両方を見る
function VegaNonReactAriaTableHead({
  className,
  ...props
}: React.ComponentProps<"th">) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        "h-10 px-2 text-left align-middle font-medium whitespace-nowrap text-foreground has-data-[slot=checkbox]:pr-0 has-[[role=checkbox]]:pr-0",
        className
      )}
      {...props}
    />
  )
}

function VegaNonReactAriaTableCell({
  className,
  ...props
}: React.ComponentProps<"td">) {
  return (
    <td
      data-slot="table-cell"
      className={cn(
        "p-2 align-middle whitespace-nowrap has-data-[slot=checkbox]:pr-0 has-[[role=checkbox]]:pr-0",
        className
      )}
      {...props}
    />
  )
}

function VegaNonReactAriaTableCaption({
  className,
  ...props
}: React.ComponentProps<"caption">) {
  return (
    <caption
      data-slot="table-caption"
      className={cn("mt-4 text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  VegaNonReactAriaTable,
  VegaNonReactAriaTableBody,
  VegaNonReactAriaTableCaption,
  VegaNonReactAriaTableCell,
  VegaNonReactAriaTableFooter,
  VegaNonReactAriaTableHead,
  VegaNonReactAriaTableHeader,
  VegaNonReactAriaTableRow,
}
