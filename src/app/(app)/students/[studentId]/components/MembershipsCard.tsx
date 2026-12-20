"use client"

import { Clock, Plus, SquarePen, Users } from "lucide-react"
import { useMemo } from "react"

import {
  MembershipPeriodCells,
  MembershipPhaseBadge,
} from "@/components/classroom/MembershipRowParts"
import { TooltipButton } from "@/components/common/TooltipButton"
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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  compareMembershipPhase,
  isCurrentMembership,
  membershipPhase,
} from "@/lib/membership"
import type {
  StudentClassroomMembershipWithStudentAndClassroom,
  StudentWithMemberships,
} from "@/types/prismaExtensions"

interface MembershipsCardProps {
  student: StudentWithMemberships
  onAddMembership: () => void
  onEditMembership: (
    membership: StudentClassroomMembershipWithStudentAndClassroom
  ) => void
  onEndMembership: (membershipId: string) => void
}

export function MembershipsCard({
  student,
  onAddMembership,
  onEditMembership,
  onEndMembership,
}: MembershipsCardProps) {
  const sortedMemberships = useMemo(() => {
    // 在籍中 → 在籍予定 → 過去。同じ時期の中は開始日の新しい順
    return [...student.memberships].sort(
      (membershipA, membershipB) =>
        compareMembershipPhase(
          membershipPhase(membershipA),
          membershipPhase(membershipB)
        ) ||
        new Date(membershipB.startDate).getTime() -
          new Date(membershipA.startDate).getTime()
    )
  }, [student.memberships])

  const tomorrow = new Date()
  tomorrow.setDate(tomorrow.getDate() + 1)

  return (
    <Card className="mb-8 border-border/50 shadow-sm">
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2">
            <Users className="h-5 w-5" />
            学級の在籍
            <span className="ml-1 text-lg font-normal text-muted-foreground tabular-nums">
              ({student.memberships.length}件)
            </span>
          </CardTitle>
          <Button
            onPress={onAddMembership}
            variant="outline"
            className="rounded-lg"
          >
            <Plus className="mr-2 h-4 w-4" />
            在籍を追加
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {sortedMemberships.length > 0 ? (
          <div className="overflow-hidden rounded-xl border border-border/50">
            <VegaNonReactAriaTable>
              <VegaNonReactAriaTableHeader className="bg-card">
                <VegaNonReactAriaTableRow className="hover:bg-transparent">
                  <VegaNonReactAriaTableHead>学級名</VegaNonReactAriaTableHead>
                  <VegaNonReactAriaTableHead className="w-24">
                    出席番号
                  </VegaNonReactAriaTableHead>
                  <VegaNonReactAriaTableHead className="w-36">
                    在籍の開始日
                  </VegaNonReactAriaTableHead>
                  <VegaNonReactAriaTableHead className="w-36">
                    在籍の終了日
                  </VegaNonReactAriaTableHead>
                  <VegaNonReactAriaTableHead>備考</VegaNonReactAriaTableHead>
                  <VegaNonReactAriaTableHead className="w-20 text-right">
                    操作
                  </VegaNonReactAriaTableHead>
                </VegaNonReactAriaTableRow>
              </VegaNonReactAriaTableHeader>
              <VegaNonReactAriaTableBody>
                {sortedMemberships.map((membership) => {
                  const phase = membershipPhase(membership)

                  return (
                    <VegaNonReactAriaTableRow
                      key={membership.id}
                      className={`group ${phase === "past" ? "opacity-50" : ""}`}
                    >
                      <VegaNonReactAriaTableCell>
                        <div className="flex items-center gap-2">
                          <span className="font-medium">
                            {membership.classroom.name}
                          </span>
                          {membership.classroom.classroomCode && (
                            <Badge
                              variant="outline"
                              className="rounded-full px-2 py-0.5 text-xs font-normal"
                            >
                              {membership.classroom.classroomCode}
                            </Badge>
                          )}
                          <MembershipPhaseBadge phase={phase} />
                        </div>
                      </VegaNonReactAriaTableCell>
                      <VegaNonReactAriaTableCell className="tabular-nums">
                        {membership.attendanceNumber || (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </VegaNonReactAriaTableCell>
                      <MembershipPeriodCells membership={membership} />
                      <VegaNonReactAriaTableCell className="text-right">
                        <div className="flex justify-end gap-1.5 opacity-60 transition-opacity group-hover:opacity-100">
                          <TooltipButton
                            label="在籍を編集"

                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 rounded-lg transition-colors hover:bg-muted"
                            onPress={() =>
                              onEditMembership({
                                ...membership,
                                student,
                              } as StudentClassroomMembershipWithStudentAndClassroom)
                            }
                          >
                            <SquarePen className="h-4 w-4" />
                          </TooltipButton>
                          {/* 明日も在籍している所属だけ終了できる（今日で終了させる）。終了日は当日を
                              含むので、今日終了した在籍は今日いっぱい在籍中のまま — 今日の在籍だけで
                              見ると、押しても消えないボタンになる。在籍予定のものは今日で終了させると
                              開始日より前に終わってしまうので出さない（編集か削除で直す） */}
                          {phase === "current" &&
                            isCurrentMembership(membership, tomorrow) && (
                              <TooltipButton
                                label="在籍を終了"

                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 rounded-lg text-muted-foreground transition-colors hover:bg-muted"
                                onPress={() => onEndMembership(membership.id)}
                              >
                                <Clock className="h-4 w-4" />
                              </TooltipButton>
                            )}
                        </div>
                      </VegaNonReactAriaTableCell>
                    </VegaNonReactAriaTableRow>
                  )
                })}
              </VegaNonReactAriaTableBody>
            </VegaNonReactAriaTable>
          </div>
        ) : (
          <div className="py-12 text-center text-muted-foreground">
            <Users className="mx-auto mb-3 h-12 w-12 opacity-30" />
            <p>学級の在籍がありません</p>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
