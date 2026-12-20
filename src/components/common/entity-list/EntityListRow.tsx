import type { KeyboardEvent, MouseEvent, ReactNode } from "react"

import {
  VegaNonReactAriaTableCell,
  VegaNonReactAriaTableRow,
} from "@/components/common/VegaNonReactAriaTable"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"

import { formatDay, formatUpdatedAt } from "./entityListDateFormat"
import type { EntityListNextStep, SortableEntityRow } from "./types"

interface EntityListRowProps<TRow> {
  sortableRow: SortableEntityRow<TRow>
  /** 名前セルの2行目 */
  summary: ReactNode
  step: EntityListNextStep
  /** 選べない理由。あれば選択を止め、`title` に出す */
  selectionDisabledReason: string | undefined
  isSelected: boolean
  onToggleSelect: (checked: boolean) => void
  /** 行そのものを押したとき（概要ページへ） */
  onOpenOverview: () => void
  /** 「次のステップ」を押したとき */
  onOpenNextStep: () => void
  /** 行末の「…」の中身 */
  rowMenu: ReactNode
}

/** 押されたのが行そのものか、行の中の別の導線かを分ける */
function stopRowActivation(event: MouseEvent<HTMLTableCellElement>) {
  event.stopPropagation()
}

/**
 * 一覧の1行。**行のどこを押しても概要ページへ飛ぶ**が、チェックボックス・
 * 「次のステップ」・「…」の3つは行クリックを止める（別の当たり判定を持つため）。
 */
export function EntityListRow<TRow>({
  sortableRow,
  summary,
  step,
  selectionDisabledReason,
  isSelected,
  onToggleSelect,
  onOpenOverview,
  onOpenNextStep,
  rowMenu,
}: EntityListRowProps<TRow>) {
  const handleRowKeyDown = (event: KeyboardEvent<HTMLTableRowElement>) => {
    // 行そのものが導線なので、マウスと同じことをキーボードからもできるようにする
    if (event.key !== "Enter" && event.key !== " ") return
    if (event.target !== event.currentTarget) return
    event.preventDefault()
    onOpenOverview()
  }

  return (
    <VegaNonReactAriaTableRow
      className="group cursor-pointer"
      tabIndex={0}
      aria-label={`${sortableRow.name}の概要を開く`}
      onClick={onOpenOverview}
      onKeyDown={handleRowKeyDown}
    >
      {/* 選択の当たり判定はこのセルの中のチェックボックスだけ */}
      <VegaNonReactAriaTableCell
        className="text-center"
        onClick={stopRowActivation}
      >
        {/* 選べない理由は Checkbox が title を受けないので包みに出す */}
        <span className="inline-flex" title={selectionDisabledReason}>
          <Checkbox
            isSelected={isSelected}
            onChange={onToggleSelect}
            isDisabled={selectionDisabledReason !== undefined}
            aria-label={`${sortableRow.name}を選択`}
          />
        </span>
      </VegaNonReactAriaTableCell>
      <VegaNonReactAriaTableCell>
        <div className="font-medium">{sortableRow.name}</div>
        <div className="text-sm text-muted-foreground">{summary}</div>
      </VegaNonReactAriaTableCell>
      <VegaNonReactAriaTableCell className="text-center text-sm text-muted-foreground tabular-nums">
        {formatDay(sortableRow.referenceDate)}
      </VegaNonReactAriaTableCell>
      {/* 更新日時は短い姿だけを出す（一覧で新しい順を見分けるための列） */}
      <VegaNonReactAriaTableCell className="text-center text-sm text-muted-foreground tabular-nums">
        {formatUpdatedAt(sortableRow.updatedAt)}
      </VegaNonReactAriaTableCell>
      {/* 概要とは別の飛び先なので、行の当たり判定を止める */}
      <VegaNonReactAriaTableCell
        className="text-center"
        onClick={stopRowActivation}
      >
        <Button
          size="sm"
          className="w-48 justify-start rounded-lg text-left"
          onPress={onOpenNextStep}
        >
          <span className="text-xs">{step.label}</span>
        </Button>
      </VegaNonReactAriaTableCell>
      {/* 行メニュー。ここも行の当たり判定を止める */}
      <VegaNonReactAriaTableCell
        className="text-center"
        onClick={stopRowActivation}
      >
        {rowMenu}
      </VegaNonReactAriaTableCell>
    </VegaNonReactAriaTableRow>
  )
}
