"use client"

import { SquarePen, Trash } from "lucide-react"

import { TooltipButton } from "@/components/common/TooltipButton"
import {
  VegaNonReactAriaTableCell,
  VegaNonReactAriaTableRow,
} from "@/components/common/VegaNonReactAriaTable"
import { Badge } from "@/components/ui/badge"
import { Checkbox } from "@/components/ui/checkbox"
import { compareMembershipPhase, membershipPhase } from "@/lib/membership"
import type { StudentWithMemberships } from "@/types/prismaExtensions"

interface StudentTableRowProps {
  student: StudentWithMemberships
  /**
   * 番号・氏名・入学年度が同じ別の生徒が一覧にいる。見分けるため、氏名の下に読みと
   * 作成日を添える（同じ値の行が並ぶのは正常で、id で区別する）
   */
  hasSameLookingStudent: boolean
  isSelected: boolean
  /** 行を押したとき（生徒の詳細を開く） */
  onOpen: () => void
  onToggleSelect: () => void
  onEdit: () => void
  onDelete: () => void
}

/** 生徒管理の一覧の1行。選択・編集・削除のボタンは行を開く押下に伝えない */
export function StudentTableRow({
  student,
  hasSameLookingStudent,
  isSelected,
  onOpen,
  onToggleSelect,
  onEdit,
  onDelete,
}: StudentTableRowProps) {
  return (
    <VegaNonReactAriaTableRow
      onClick={onOpen}
      className="group cursor-pointer"
      data-state={isSelected ? "selected" : undefined}
    >
      <VegaNonReactAriaTableCell
        className="w-10"
        onClick={(e) => e.stopPropagation()}
      >
        <Checkbox
          isSelected={isSelected}
          onChange={onToggleSelect}
          aria-label={`${student.lastName} ${student.firstName}を選択`}
        />
      </VegaNonReactAriaTableCell>
      <VegaNonReactAriaTableCell className="font-mono text-sm">
        {student.studentNumber}
      </VegaNonReactAriaTableCell>
      <VegaNonReactAriaTableCell className="font-medium">
        {student.lastName} {student.firstName}
        {hasSameLookingStudent && (
          <div className="text-xs font-normal text-muted-foreground">
            {student.lastNameKana} {student.firstNameKana}・作成{" "}
            {student.createdAt.toLocaleDateString("ja-JP")}
          </div>
        )}
      </VegaNonReactAriaTableCell>
      <VegaNonReactAriaTableCell className="tabular-nums">
        {student.enrollmentYear || (
          <span className="text-muted-foreground">未設定</span>
        )}
      </VegaNonReactAriaTableCell>
      <VegaNonReactAriaTableCell>
        <div className="flex flex-wrap gap-1.5">
          {/* 在籍中 → 在籍予定 → 過去の順に（同じ時期の中は開始日の新しい順）。
              在籍予定は点線の枠と「予定」で、過去在籍は薄い枠で分ける */}
          {student.memberships
            .toSorted((membershipA, membershipB) =>
              compareMembershipPhase(
                membershipPhase(membershipA),
                membershipPhase(membershipB)
              )
            )
            .map((membership) => {
              const phase = membershipPhase(membership)
              if (phase === "current") {
                return (
                  <Badge
                    key={membership.id}
                    variant="secondary"
                    className="rounded-full px-2.5 py-0.5 text-xs font-normal"
                  >
                    {membership.classroom.name}
                  </Badge>
                )
              }
              if (phase === "upcoming") {
                return (
                  <Badge
                    key={membership.id}
                    variant="outline"
                    title={`在籍予定（${new Date(membership.startDate).toLocaleDateString("ja-JP")}から）`}
                    className="rounded-full border-dashed px-2.5 py-0.5 text-xs font-normal"
                  >
                    {membership.classroom.name}
                    <span className="ml-1 text-muted-foreground">予定</span>
                  </Badge>
                )
              }
              return (
                <Badge
                  key={membership.id}
                  variant="outline"
                  title="過去在籍"
                  className="rounded-full px-2.5 py-0.5 text-xs font-normal text-muted-foreground"
                >
                  {membership.classroom.name}
                </Badge>
              )
            })}
          {student.memberships.length === 0 && (
            <span className="text-sm text-muted-foreground">未在籍</span>
          )}
        </div>
      </VegaNonReactAriaTableCell>
      <VegaNonReactAriaTableCell className="text-right">
        <div className="flex justify-end gap-1.5 opacity-60 transition-opacity group-hover:opacity-100">
          <TooltipButton
            label="生徒を編集"
            variant="ghost"
            size="icon"
            className="h-8 w-8 rounded-lg transition-colors hover:bg-muted"
            onPress={onEdit}
          >
            <SquarePen className="h-4 w-4" />
          </TooltipButton>
          <TooltipButton
            label="生徒を削除"
            variant="ghost"
            size="icon"
            className="h-8 w-8 rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
            onPress={onDelete}
          >
            <Trash className="h-4 w-4" />
          </TooltipButton>
        </div>
      </VegaNonReactAriaTableCell>
    </VegaNonReactAriaTableRow>
  )
}
