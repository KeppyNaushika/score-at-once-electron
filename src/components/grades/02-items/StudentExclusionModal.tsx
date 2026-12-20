"use client"

import { useMutation, useQuery } from "@tanstack/react-query"
import { Users } from "lucide-react"
import { useMemo } from "react"

import {
  VegaNonReactAriaTable,
  VegaNonReactAriaTableBody,
  VegaNonReactAriaTableCell,
  VegaNonReactAriaTableHead,
  VegaNonReactAriaTableHeader,
  VegaNonReactAriaTableRow,
} from "@/components/common/VegaNonReactAriaTable"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Dialog, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
  buildGradeExclusionKey,
  type GradeItemExclusionRow,
  gradeItemExclusionsQuery,
  setGradeItemExclusionMutation,
} from "@/queries/gradeAdjustment"
import { type GradeStudentRow } from "@/queries/gradeRoster"
import type { GradeItemWithDataSources } from "@/types/grade.types"

/** 未取得のときに毎回新しい配列を作らないための空値 */
const EMPTY_EXCLUSIONS: GradeItemExclusionRow[] = []

interface StudentExclusionModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  gradeId: string
  gradeItems: GradeItemWithDataSources[]
  students: GradeStudentRow[]
  classroomIds: string[]
}

export function StudentExclusionModal({
  open,
  onOpenChange,
  gradeId,
  gradeItems,
  students,
  classroomIds,
}: StudentExclusionModalProps) {
  const { data: exclusions = EMPTY_EXCLUSIONS, isPending: loading } = useQuery(
    gradeItemExclusionsQuery(gradeId)
  )
  // 引きやすい形へ畳むのは表示側の計算。取得は行のまま持つ
  const exclusionSet = useMemo(
    () => new Set(exclusions.map(buildGradeExclusionKey)),
    [exclusions]
  )
  const setExclusion = useMutation(setGradeItemExclusionMutation(gradeId))

  const classroomIdSet = useMemo(() => new Set(classroomIds), [classroomIds])

  const exclusionCount = exclusionSet.size

  return (
    <Dialog isOpen={open} onOpenChange={onOpenChange} className="max-w-4xl">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <Users className="h-5 w-5" />
          対象生徒設定
          {exclusionCount > 0 && (
            <Badge variant="secondary" className="text-xs">
              {exclusionCount}件除外中
            </Badge>
          )}
        </DialogTitle>
      </DialogHeader>

      {loading ? (
        <div className="flex h-48 items-center justify-center">
          <p className="text-muted-foreground">読み込み中...</p>
        </div>
      ) : students.length === 0 ? (
        <div className="py-8 text-center text-sm text-muted-foreground">
          対象生徒がいません。
        </div>
      ) : (
        <div className="max-h-[60vh] overflow-auto">
          <VegaNonReactAriaTable>
            <VegaNonReactAriaTableHeader>
              <VegaNonReactAriaTableRow>
                <VegaNonReactAriaTableHead className="sticky left-0 z-10 bg-white">
                  生徒
                </VegaNonReactAriaTableHead>
                {gradeItems.map((gradeItem) => (
                  <VegaNonReactAriaTableHead
                    key={gradeItem.id}
                    className="text-center"
                  >
                    <div className="text-xs">{gradeItem.name}</div>
                  </VegaNonReactAriaTableHead>
                ))}
              </VegaNonReactAriaTableRow>
            </VegaNonReactAriaTableHeader>
            <VegaNonReactAriaTableBody>
              {students.map((gradeStudent) => {
                const membership = gradeStudent.student.memberships.find(
                  (candidate) => classroomIdSet.has(candidate.classroomId)
                )
                return (
                  <VegaNonReactAriaTableRow key={gradeStudent.id}>
                    <VegaNonReactAriaTableCell className="sticky left-0 z-10 bg-white">
                      <div className="flex items-center gap-2 text-sm whitespace-nowrap">
                        {membership && (
                          <span className="text-muted-foreground">
                            {membership.classroom.name}
                          </span>
                        )}
                        <span className="text-muted-foreground tabular-nums">
                          {membership?.attendanceNumber ?? "-"}
                        </span>
                        <span>
                          {gradeStudent.student.lastName}{" "}
                          {gradeStudent.student.firstName}
                        </span>
                      </div>
                    </VegaNonReactAriaTableCell>
                    {gradeItems.map((gradeItem) => {
                      const target = {
                        gradeStudentId: gradeStudent.id,
                        gradeItemId: gradeItem.id,
                      }
                      const excluded = exclusionSet.has(
                        buildGradeExclusionKey(target)
                      )
                      return (
                        <VegaNonReactAriaTableCell
                          key={gradeItem.id}
                          className="text-center"
                        >
                          <Checkbox
                            aria-label={`${gradeStudent.student.lastName} ${gradeStudent.student.firstName} を${gradeItem.name}に含める`}
                            isSelected={!excluded}
                            onChange={() =>
                              setExclusion.mutate({
                                target,
                                excluded: !excluded,
                              })
                            }
                          />
                        </VegaNonReactAriaTableCell>
                      )
                    })}
                  </VegaNonReactAriaTableRow>
                )
              })}
            </VegaNonReactAriaTableBody>
          </VegaNonReactAriaTable>
        </div>
      )}

      <div className="flex items-center justify-between border-t pt-3">
        <p className="text-xs text-muted-foreground">
          チェックあり = 含める（既定）、チェックなし = 除外する
        </p>
        <Button variant="outline" onPress={() => onOpenChange(false)}>
          閉じる
        </Button>
      </div>
    </Dialog>
  )
}
