"use client"

import type {
  RosterColumn,
  RosterRow,
  RosterTableSlots,
} from "@/components/common/roster-table/types"
import { DragHandle, useSortableRow } from "@/components/common/sortable-table"
import {
  VegaNonReactAriaTableCell,
  VegaNonReactAriaTableRow,
} from "@/components/common/VegaNonReactAriaTable"
import { Checkbox } from "@/components/ui/checkbox"

interface RosterTableRowProps {
  row: RosterRow
  isSelected: boolean
  /** 行・チェックボックスの押下（Shift の範囲選択に使うので押したときのイベントごと渡す） */
  onToggleSelection: (studentId: string, event: { shiftKey: boolean }) => void
  additionalColumns: RosterColumn[]
  rowActionButtons?: RosterTableSlots["rowActionButtons"]
}

/**
 * ドラッグ可能な名簿テーブル行
 *
 * コア列（学籍番号/氏名/ふりがな/学級/出席番号）に加え、スロットの追加列・
 * 行アクションボタンを描画する。
 */
export function RosterTableRow({
  row,
  isSelected,
  onToggleSelection,
  additionalColumns,
  rowActionButtons,
}: RosterTableRowProps) {
  const { setNodeRef, style, isDragging, dragHandleProps } = useSortableRow(
    row.id
  )

  return (
    <VegaNonReactAriaTableRow
      ref={setNodeRef}
      style={style}
      className={`${isDragging ? "bg-muted/50 shadow-lg" : ""} cursor-pointer`}
      // Shift+クリックで範囲を選ぶとき、文字列の選択が伸びないようにする
      onMouseDown={(event) => {
        if (event.shiftKey) event.preventDefault()
      }}
      onClick={(event) => {
        if (!event.defaultPrevented) {
          onToggleSelection(row.id, event)
        }
      }}
    >
      <VegaNonReactAriaTableCell>
        <div className="flex items-center gap-2">
          <DragHandle dragHandleProps={dragHandleProps} />
          {/* 行の onClick へ泡立つと同じトグルが2回走るので、箱のクリックはここで止める */}
          <span className="flex" onClick={(event) => event.stopPropagation()}>
            <Checkbox
              isSelected={isSelected}
              // 選択は呼び手が持つ（制御）。トグルは押下のイベントから行い、
              // Shift を範囲選択へ届ける。Space キーの押下もここへ来る
              onPress={(event) => onToggleSelection(row.id, event)}
              aria-label={`${row.lastName} ${row.firstName}を選択`}
            />
          </span>
        </div>
      </VegaNonReactAriaTableCell>
      <VegaNonReactAriaTableCell className="text-center font-medium">
        {row.classroomInfo.attendanceNumber ?? "-"}
      </VegaNonReactAriaTableCell>
      <VegaNonReactAriaTableCell className="font-mono">
        {row.studentNumber}
      </VegaNonReactAriaTableCell>
      <VegaNonReactAriaTableCell className="font-medium">
        {row.lastName} {row.firstName}
      </VegaNonReactAriaTableCell>
      <VegaNonReactAriaTableCell className="text-muted-foreground">
        {row.kana}
      </VegaNonReactAriaTableCell>
      <VegaNonReactAriaTableCell>
        {row.classroomInfo.classroom?.name ?? "-"}
      </VegaNonReactAriaTableCell>
      {additionalColumns.map((column) => (
        <VegaNonReactAriaTableCell
          key={column.key}
          className={column.cellClassName}
        >
          {column.cell(row)}
        </VegaNonReactAriaTableCell>
      ))}
      {rowActionButtons && (
        <VegaNonReactAriaTableCell className={rowActionButtons.cellClassName}>
          <div onClick={(e) => e.stopPropagation()}>
            {rowActionButtons.render(row)}
          </div>
        </VegaNonReactAriaTableCell>
      )}
    </VegaNonReactAriaTableRow>
  )
}
