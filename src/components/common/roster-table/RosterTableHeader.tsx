"use client"

import { GripVertical } from "lucide-react"

import { CheckboxWithIndeterminateMinus } from "@/components/common/CheckboxWithIndeterminateMinus"
import type {
  RosterColumn,
  RosterRow,
  RosterTableSlots,
} from "@/components/common/roster-table/types"
import {
  VegaNonReactAriaTableHead,
  VegaNonReactAriaTableHeader,
  VegaNonReactAriaTableRow,
} from "@/components/common/VegaNonReactAriaTable"

interface RosterTableHeaderProps {
  sortedRows: RosterRow[]
  selectedIds: Set<string>
  onSelectAll: (checked: boolean) => void
  additionalColumns: RosterColumn[]
  rowActionButtons?: RosterTableSlots["rowActionButtons"]
}

export function RosterTableHeader({
  sortedRows,
  selectedIds,
  onSelectAll,
  additionalColumns,
  rowActionButtons,
}: RosterTableHeaderProps) {
  // 全部・一部・なしの3状態（学級管理・生徒管理の `SelectableListTable` と同じ表し方）
  const selectedRowCount = sortedRows.filter((row) =>
    selectedIds.has(row.id)
  ).length
  const allSelected =
    sortedRows.length > 0 && selectedRowCount === sortedRows.length
  const someSelected = selectedRowCount > 0 && !allSelected

  return (
    <VegaNonReactAriaTableHeader className="sticky top-0 z-10 bg-background">
      <VegaNonReactAriaTableRow>
        <VegaNonReactAriaTableHead className="w-25">
          <div className="flex items-center gap-2">
            <GripVertical className="h-4 w-4 text-muted-foreground" />
            <CheckboxWithIndeterminateMinus
              isSelected={allSelected}
              isIndeterminate={someSelected}
              onChange={onSelectAll}
              aria-label="全選択"
            />
          </div>
        </VegaNonReactAriaTableHead>
        <VegaNonReactAriaTableHead className="w-20">
          出席番号
        </VegaNonReactAriaTableHead>
        <VegaNonReactAriaTableHead className="w-25">
          学籍番号
        </VegaNonReactAriaTableHead>
        <VegaNonReactAriaTableHead>氏名</VegaNonReactAriaTableHead>
        <VegaNonReactAriaTableHead>カナ</VegaNonReactAriaTableHead>
        <VegaNonReactAriaTableHead>学級</VegaNonReactAriaTableHead>
        {additionalColumns.map((column) => (
          <VegaNonReactAriaTableHead
            key={column.key}
            className={column.headerClassName}
          >
            {column.header}
          </VegaNonReactAriaTableHead>
        ))}
        {rowActionButtons && (
          <VegaNonReactAriaTableHead
            className={rowActionButtons.headerClassName}
          >
            {rowActionButtons.header}
          </VegaNonReactAriaTableHead>
        )}
      </VegaNonReactAriaTableRow>
    </VegaNonReactAriaTableHeader>
  )
}
