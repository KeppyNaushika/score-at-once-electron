"use client"

import { useDroppable } from "@dnd-kit/core"
import { Ban, X } from "lucide-react"
import { Pressable } from "react-aria-components"

import { VegaNonReactAriaTableCell } from "@/components/common/VegaNonReactAriaTable"
import {
  CellActionContextMenu,
  CellActionMenuButton,
  type CellMenuAction,
} from "@/components/exams/06-student-answers/student-answer-table/components/CellActionMenu"
import type { EmptyTableCellProps } from "@/components/exams/06-student-answers/student-answer-table/types"
import { encodeCellDroppableId } from "@/components/exams/06-student-answers/student-answer-table/utils/dragDropUtils"
import { ContextMenuTrigger } from "@/components/ui/context-menu"

export function EmptyTableCell({
  examStudent,
  examPage,
  isPositionDisabled,
  isPendingChange = false,
  mode = "upload",
  hasExistingAnswer = false,
  allowOverwrite = false,
  disabledReason,
  onTogglePosition,
}: EmptyTableCellProps) {
  // 無効化理由のテキストを取得
  const getDisabledReasonText = () => {
    // 確認モード（view）では「答案なし」と表示
    if (mode === "view") {
      return "答案なし"
    }

    // uploadモードでは詳細な理由を表示
    switch (disabledReason) {
      case "absent_student":
        return "欠席生徒"
      case "row":
        return "行無効"
      case "column":
        return "列無効"
      case "position":
        return "セル無効"
      case "existing_answer":
        return "既存答案あり（上書き無効）"
      case undefined:
      case null:
        return "空セル"
      default:
        return "空セル"
    }
  }

  // 右クリックメニューを表示するかの判定（uploadモードでは無効セルでもメニュー表示）
  const shouldShowContextMenu = mode === "upload"
  const cellActions: CellMenuAction[] = [
    {
      id: "toggle-position",
      icon: isPositionDisabled ? <X /> : <Ban />,
      label: isPositionDisabled ? "セルを有効化" : "セルを無効化",
      onAction: () => onTogglePosition?.(),
    },
  ]

  // 確認モード（方式B）: 空セルも答案のドロップ先にする。
  // セル座標を droppable ID にして handleDragEnd で (studentId, pageNumber) を復号する。
  // upload では disabled にして方式A（ファイル間の並べ替え）に影響させない。
  // 欠席生徒のマスは「答案なし」表示だが、欠席者に答案を割り当てないようドロップ不可にする。
  const isAbsentStudent = examStudent?.status === "absent"
  const { setNodeRef, isOver } = useDroppable({
    id:
      examStudent && examPage
        ? encodeCellDroppableId(examStudent, examPage)
        : "cell:none:none",
    disabled: mode !== "view" || !examStudent || isAbsentStudent,
  })
  const isDropTarget = mode === "view" && isOver

  const cellContent = (
    <div className="flex h-full w-full items-center justify-center">
      {isPositionDisabled ? (
        <div className="flex flex-col items-center">
          <Ban className="h-6 w-6 text-gray-400" />
          <div className="mt-1 text-center text-xs text-gray-500">
            {getDisabledReasonText()}
          </div>
        </div>
      ) : (
        <div className="text-xs text-gray-400">
          {hasExistingAnswer ? "答案画像あり" : "空セル"}
          {examStudent && (
            <div className="mt-1">
              {examStudent.student.lastName} {examStudent.student.firstName}
            </div>
          )}
          {examPage && <div>P{examPage.pageNumber}</div>}
        </div>
      )}
    </div>
  )

  return (
    <VegaNonReactAriaTableCell
      ref={setNodeRef}
      className={`relative h-32 w-32 border p-1 transition-colors ${
        isPositionDisabled ? "bg-gray-100" : "bg-white"
      } ${
        isDropTarget ? "bg-blue-100 outline outline-2 outline-blue-500" : ""
      }`}
    >
      {shouldShowContextMenu ? (
        <>
          <ContextMenuTrigger>
            {/* 右クリックメニューの起点。Pressable はフォーカスできる子を要るので
                tabIndex=-1 で受ける（Tab の止まり先は増やさない） */}
            <Pressable>
              <div
                role="button"
                tabIndex={-1}
                className="h-full w-full outline-none"
              >
                {cellContent}
              </div>
            </Pressable>
            <CellActionContextMenu actions={cellActions} />
          </ContextMenuTrigger>
          {/* 右クリックを知らなくても、タッチでもキーボードでも同じ項目を開けるようにする */}
          <CellActionMenuButton
            label="セルの操作"
            actions={cellActions}
            className="absolute right-1 bottom-1 z-50 size-5 bg-white/80"
          />
        </>
      ) : (
        cellContent
      )}

      {/* 変更予定オーバーレイ */}
      {isPendingChange && (
        <div className="pointer-events-none absolute inset-0 z-40 animate-pulse border-4 border-red-500 bg-red-500/30" />
      )}

      {/* 既存答案警告オーバーレイ（上書きオン時のみ表示） */}
      {hasExistingAnswer && mode === "upload" && allowOverwrite && (
        <div className="pointer-events-none absolute inset-0 z-30 border-2 border-orange-500 bg-orange-500/20" />
      )}
    </VegaNonReactAriaTableCell>
  )
}
