"use client"

import { useMutation, useQueryClient } from "@tanstack/react-query"
import { ArrowDown01 } from "lucide-react"
import { useMemo } from "react"

import {
  type ClassroomRosterEntry,
  type ClassroomRosterFlagColumn,
  ClassroomRosterManager,
} from "@/components/common/classroom-roster"
import type { ExamClassroomWithMemberships } from "@/electron-src/lib/prisma/examClassroom"
import {
  addExamClassroomMutation,
  availableExamClassroomsQuery,
  reorderExamClassroomsMutation,
} from "@/queries/examClassroom"

interface ClassroomExamManagerProps {
  examId: string
  examClassrooms: ExamClassroomWithMemberships[]
  /** 失敗は throw で伝える（確認ダイアログが開いたまま理由を出す） */
  onRemoveClassroom: (examClassroomId: string) => Promise<void>
  onUpdateClassroom: (
    examClassroomId: string,
    options: { administered?: boolean }
  ) => Promise<unknown>
  /** 変更後の読み直し。読み直しが終わるまでを解決に含めて返す */
  onClassroomsChanged?: () => void | Promise<void>
  showAddDialog?: boolean
  onShowAddDialogChange?: (open: boolean) => void
}

/**
 * 試験-学級関連の管理コンポーネント
 *
 * 共通 {@link ClassroomRosterManager} を試験向けに構成する薄いラッパー。
 * 試験は「再採番(administered)」フラグ列を持ち、削除は登録解除のみ（生徒は受験者に残す）。
 * ※生徒の追加は「生徒を追加」モーダルで行う。
 */
export function ClassroomExamManager({
  examId,
  examClassrooms,
  onRemoveClassroom,
  onUpdateClassroom,
  onClassroomsChanged,
  showAddDialog,
  onShowAddDialogChange,
}: ClassroomExamManagerProps) {
  const queryClient = useQueryClient()
  const addExamClassroom = useMutation(addExamClassroomMutation(examId))
  const reorderExamClassrooms = useMutation(
    reorderExamClassroomsMutation(examId)
  )

  const entries = useMemo<ClassroomRosterEntry[]>(
    () =>
      examClassrooms.map((examClassroom) => ({
        id: examClassroom.id,
        classroomId: examClassroom.classroomId,
        name: examClassroom.classroom.name,
        classroomCode: examClassroom.classroom.classroomCode,
        grade: examClassroom.classroom.grade,
        studentCount: examClassroom.classroom.memberships.length,
        order: examClassroom.order,
      })),
    [examClassrooms]
  )

  // examClassroomId → administered の参照（行ごとの線形検索を避ける）
  const administeredById = useMemo(
    () =>
      new Map(
        examClassrooms.map((examClassroom) => [
          examClassroom.id,
          examClassroom.administered,
        ])
      ),
    [examClassrooms]
  )

  const administeredCount = examClassrooms.filter(
    (examClassroom) => examClassroom.administered
  ).length

  const flagColumns = useMemo<ClassroomRosterFlagColumn[]>(
    () => [
      {
        key: "administered",
        label: "再採番",
        header: (
          <div className="flex items-center justify-center gap-1">
            <ArrowDown01 className="h-4 w-4" />
            <span>再採番</span>
          </div>
        ),
        checked: (entry) => administeredById.get(entry.id) ?? false,
        onChange: async (entry, checked) => {
          await onUpdateClassroom(entry.id, { administered: checked })
        },
      },
    ],
    [administeredById, onUpdateClassroom]
  )

  return (
    <ClassroomRosterManager
      scopeId={examId}
      entries={entries}
      flagColumns={flagColumns}
      removalMode="unlink-only"
      description={
        <>
          再採番（並べ替え・出席番号）の対象の学級を管理します。受験生徒の登録は「生徒を登録」から行います。
          {entries.length > 0 && <> • 再採番対象: {administeredCount}学級</>}
        </>
      }
      emptyHint="「学級を対応付ける」ボタンから学級を対応付けてください"
      // 候補は境界が返す学級（在籍を同梱）をそのまま渡す。人数は表示側が数える
      fetchAvailableClassrooms={() =>
        queryClient.fetchQuery(availableExamClassroomsQuery(examId))
      }
      onAddClassrooms={async (classroomIds) => {
        for (const classroomId of classroomIds) {
          // administered の学級は既定で教員集計・生徒表示の対象（移行の
          // studentReport=administered と整合）。出力スコープは後から「9. 結果」の
          // 統計対象学級（StatisticsClassroomSelector）で調整可能。
          await addExamClassroom.mutateAsync({
            examId,
            classroomId,
            administered: true,
            teacherStatistics: true,
            studentReport: true,
          })
        }
      }}
      onReorder={async (orderedIds) => {
        await reorderExamClassrooms.mutateAsync({ examId, orderedIds })
      }}
      onRemove={async (entry) => {
        await onRemoveClassroom(entry.id)
      }}
      onChanged={onClassroomsChanged}
      showAddDialog={showAddDialog}
      onShowAddDialogChange={onShowAddDialogChange}
    />
  )
}
