"use client"

import { useSortable } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { Ban, X } from "lucide-react"
import { Pressable } from "react-aria-components"

import { VegaNonReactAriaTableCell } from "@/components/common/VegaNonReactAriaTable"
import {
  CellActionContextMenu,
  CellActionMenuButton,
  type CellMenuAction,
} from "@/components/exams/06-student-answers/student-answer-table/components/CellActionMenu"
import type { SortableTableCellProps } from "@/components/exams/06-student-answers/student-answer-table/types"
import { ContextMenuTrigger } from "@/components/ui/context-menu"

/**
 * アップロード（方式A）専用の並べ替えセル。sortable による並べ替えと、
 * 答案画像／セルの無効化メニュー（右クリックと右下の「…」のボタン）を提供する。
 * 確認モード（方式B）は DraggableAnswerCell を使うため、ここに view 用の分岐は持たない。
 */
export function SortableTableCell({
  id,
  hasFile,
  isPositionDisabled,
  isFileDisabled,
  onTogglePosition,
  onToggleFileDisabled,
  fileId,
  children,
}: SortableTableCellProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id,
    disabled: !hasFile || isFileDisabled || isPositionDisabled,
  })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  }

  const cellActions: CellMenuAction[] = [
    ...(hasFile
      ? [
          {
            id: "toggle-file",
            icon: isFileDisabled ? <X /> : <Ban />,
            label: isFileDisabled ? "答案画像を有効化" : "答案画像を無効化",
            onAction: onToggleFileDisabled,
          },
        ]
      : []),
    {
      id: "toggle-position",
      icon: isPositionDisabled ? <X /> : <Ban />,
      label: isPositionDisabled ? "セルを有効化" : "セルを無効化",
      onAction: onTogglePosition,
      isSeparatedBefore: hasFile,
    },
  ]

  return (
    <VegaNonReactAriaTableCell
      ref={setNodeRef}
      style={style}
      className={`relative h-32 w-32 border p-1 transition-all ${
        hasFile && !isFileDisabled && !isPositionDisabled
          ? "cursor-grab active:cursor-grabbing"
          : ""
      } ${isPositionDisabled ? "bg-gray-100" : "bg-white"} ${
        isFileDisabled ? "bg-red-50" : ""
      }`}
      data-file-id={fileId}
    >
      <ContextMenuTrigger>
        {/* 右クリックメニューの起点は react-aria の Pressable がフォーカスと押下を受けるので、
            @dnd-kit の属性（role・tabIndex）も掴む要素であるこの div に付ける */}
        <Pressable>
          <div className="h-full w-full" {...attributes} {...listeners}>
            {children}
          </div>
        </Pressable>
        <CellActionContextMenu actions={cellActions} />
      </ContextMenuTrigger>
      {/* 同じ項目を押して開けるボタン。掴む要素（上の div）の外に置き、ドラッグと分ける */}
      <CellActionMenuButton
        label={hasFile ? "答案画像とセルの操作" : "セルの操作"}
        actions={cellActions}
        className="absolute right-1 bottom-1 z-50 size-5 bg-white/80"
      />
    </VegaNonReactAriaTableCell>
  )
}
