"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Plus, Users } from "lucide-react"
import { useCallback, useMemo, useState } from "react"

import { ClassroomExamManager } from "@/components/exams/05-students/components/ClassroomExamManager"
import { ClassroomStatisticsCards } from "@/components/exams/05-students/components/exam-students-page/components/ClassroomStatisticsCards"
import { StudentStatisticsCards } from "@/components/exams/05-students/components/exam-students-page/components/StudentStatisticsCards"
import { useExamStudentsData } from "@/components/exams/05-students/components/exam-students-page/hooks/useExamStudentsData"
import ExamStudentAddModal from "@/components/exams/05-students/components/ExamStudentAddModal"
import SortableStudentTable from "@/components/exams/05-students/components/SortableStudentTable"
import { StudentGraderAssignmentTable } from "@/components/exams/05-students/components/StudentGraderAssignmentTable"
import StudentRemovalConfirmModal from "@/components/exams/05-students/components/StudentRemovalConfirmModal"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useCurrentUser } from "@/contexts/CurrentUserContext"
import { useRouteParams } from "@/hooks/useRouteParams"
import {
  type ExamClassroomRow,
  examClassroomsQuery,
  removeExamClassroomMutation,
  updateExamClassroomMutation,
} from "@/queries/examClassroom"
import {
  cropRegionAssignmentsQuery,
  examStudentAssignmentsQuery,
} from "@/queries/scoring"
import { examMembersQuery } from "@/queries/userExam"

/** 未取得のときに毎回新しい配列を作らないための空値 */
const EMPTY_EXAM_CLASSROOMS: ExamClassroomRow[] = []

export default function StudentsPage() {
  const queryClient = useQueryClient()
  const currentUser = useCurrentUser()
  const params = useRouteParams()
  const examId = params.examId ?? ""

  const [activeTab, setActiveTab] = useState("students")
  const [showAddClassroomDialog, setShowAddClassroomDialog] = useState(false)

  const {
    loading,
    students,
    classrooms,
    searchTerm,
    setSearchTerm,
    statusFilter,
    setStatusFilter,
    selectedClassroomId,
    setSelectedClassroomId,
    showAddDialog,
    setShowAddDialog,
    showRemovalConfirm,
    setShowRemovalConfirm,
    setStudentsToRemove,
    selectedStudentsForRemoval,
    removalDeletionCounts,
    canConfirmStudentRemoval,
    studentRemovalRefusalMessage,
    refreshStudentData,
    updateStudentStatus,
    updateStudentOrders,
    handleStudentSelectionChange,
    handleSelectAll,
    initiateStudentRemoval,
    confirmStudentRemoval,
    filteredStudents,
    studentsForRemovalData,
    placementByStudent,
  } = useExamStudentsData({ examId })

  const {
    data: examClassrooms = EMPTY_EXAM_CLASSROOMS,
    isPending: classroomsLoading,
  } = useQuery(examClassroomsQuery(examId))
  const removeExamClassroom = useMutation(removeExamClassroomMutation(examId))
  const updateExamClassroom = useMutation(updateExamClassroomMutation(examId))

  /**
   * 採点担当を出すかと、直せるか。設問の担当（03）と同じ取得で決める
   * （参加者が1人なら担当という概念そのものが要らないので、タブを出さない）。
   */
  const { data: cropRegionAssignmentData } = useQuery({
    ...cropRegionAssignmentsQuery(examId, currentUser.id),
    enabled: Boolean(examId),
  })
  const showAssignments = (cropRegionAssignmentData?.memberCount ?? 0) > 1
  const canManageAssignments = cropRegionAssignmentData?.canManage ?? false
  // 誰が担当かは所有者でなくても知りたいので、協調採点の試験なら全員が引く
  const { data: examMembers } = useQuery({
    ...examMembersQuery(examId),
    enabled: Boolean(examId) && showAssignments,
  })
  const { data: examStudentAssignments } = useQuery({
    ...examStudentAssignmentsQuery(examId),
    enabled: Boolean(examId) && showAssignments,
  })
  /** 担当の対応表の列。参加者の実体をそのまま並べる */
  const graders = useMemo(
    () => (examMembers ?? []).map((member) => member.user),
    [examMembers]
  )
  /** どのマスに担当が入っているか。取得は行のまま持ち、マスを引く id の対へここで畳む */
  const assignedUserIdsByExamStudentId = useMemo(() => {
    const assignedUserIds = new Map<string, Set<string>>()
    for (const assignment of examStudentAssignments ?? []) {
      const userIds =
        assignedUserIds.get(assignment.examStudentId) ?? new Set<string>()
      userIds.add(assignment.userId)
      assignedUserIds.set(assignment.examStudentId, userIds)
    }
    return assignedUserIds
  }, [examStudentAssignments])

  const refreshExamClassrooms = useCallback(
    () =>
      queryClient.invalidateQueries({
        queryKey: examClassroomsQuery(examId).queryKey,
      }),
    [queryClient, examId]
  )
  // 失敗は投げたまま返す。握りつぶすと解除の確認が成功したように閉じる
  // （確認側は失敗を受けて開いたまま理由を出す）
  const removeClassroom = useCallback(
    async (examClassroomId: string) => {
      await removeExamClassroom.mutateAsync(examClassroomId)
    },
    [removeExamClassroom]
  )
  const updateClassroom = useCallback(
    async (
      examClassroomId: string,
      options: {
        administered?: boolean
        teacherStatistics?: boolean
        studentReport?: boolean
      }
    ) => {
      try {
        return await updateExamClassroom.mutateAsync({
          id: examClassroomId,
          ...options,
        })
      } catch {
        return null
      }
    },
    [updateExamClassroom]
  )

  if (loading || classroomsLoading) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner className="size-6" />
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col">
      <Tabs
        selectedKey={activeTab}
        onSelectionChange={(selectedKey) => setActiveTab(String(selectedKey))}
        className="flex flex-1 flex-col px-6 pt-4"
      >
        {/* タブ・統計・アクションボタン */}
        <div className="mb-4 flex items-center gap-4">
          <TabsList className="flex-1">
            <TabsTrigger id="students" className="flex-1">
              受験生徒一覧
            </TabsTrigger>
            <TabsTrigger id="classrooms" className="flex-1">
              学級の対応付け
            </TabsTrigger>
            {showAssignments && (
              <TabsTrigger id="grader-assignment" className="flex-1">
                採点担当
              </TabsTrigger>
            )}
          </TabsList>

          <div className="flex items-center gap-4">
            {activeTab === "students" ? (
              <>
                <StudentStatisticsCards students={students} />
                <div className="flex gap-2">
                  {selectedStudentsForRemoval.size > 0 && (
                    <Button
                      variant="destructive"
                      onPress={initiateStudentRemoval}
                    >
                      <Users className="mr-2 h-4 w-4" />
                      選択した生徒の登録を外す (
                      {selectedStudentsForRemoval.size})
                    </Button>
                  )}
                  <Button onPress={() => setShowAddDialog(true)}>
                    <Plus className="mr-2 h-4 w-4" />
                    生徒を登録
                  </Button>
                </div>
              </>
            ) : activeTab === "classrooms" ? (
              <>
                <ClassroomStatisticsCards examClassrooms={examClassrooms} />
                <Button onPress={() => setShowAddClassroomDialog(true)}>
                  <Plus className="mr-2 h-4 w-4" />
                  学級を対応付ける
                </Button>
              </>
            ) : null}
          </div>
        </div>

        {/* 受験生徒タブ */}
        <TabsContent id="students" className="flex-1 overflow-auto pb-6">
          {/* 生徒一覧テーブル */}
          <div className="mb-6">
            <SortableStudentTable
              classrooms={classrooms}
              onStudentStatusUpdate={updateStudentStatus}
              onStudentOrderUpdate={updateStudentOrders}
              selectedStudents={selectedStudentsForRemoval}
              onStudentSelectionChange={handleStudentSelectionChange}
              onSelectAll={handleSelectAll}
              students={students}
              filteredStudents={filteredStudents}
              placementByStudent={placementByStudent}
              examId={examId}
              searchTerm={searchTerm}
              onSearchChange={setSearchTerm}
              selectedClassroomId={selectedClassroomId}
              onClassroomChange={setSelectedClassroomId}
              statusFilter={statusFilter}
              onStatusChange={setStatusFilter}
            />
          </div>
        </TabsContent>

        {/* 受験学級タブ */}
        <TabsContent id="classrooms" className="flex-1 overflow-auto pb-6">
          <ClassroomExamManager
            examId={examId}
            examClassrooms={examClassrooms}
            onRemoveClassroom={removeClassroom}
            onUpdateClassroom={updateClassroom}
            onClassroomsChanged={async () => {
              await Promise.all([refreshExamClassrooms(), refreshStudentData()])
            }}
            showAddDialog={showAddClassroomDialog}
            onShowAddDialogChange={setShowAddClassroomDialog}
          />
        </TabsContent>

        {/* 採点担当タブ（協調採点の試験だけ） */}
        {showAssignments && (
          <TabsContent
            id="grader-assignment"
            className="flex-1 overflow-auto pb-6"
          >
            <StudentGraderAssignmentTable
              examId={examId}
              examStudents={students}
              placementByStudent={placementByStudent}
              graders={graders}
              assignedUserIdsByExamStudentId={assignedUserIdsByExamStudentId}
              canManage={canManageAssignments}
            />
          </TabsContent>
        )}
      </Tabs>

      {/* 追加モーダル */}
      <ExamStudentAddModal
        isOpen={showAddDialog}
        onClose={() => setShowAddDialog(false)}
        examId={examId}
        onStudentsAdded={() => {
          refreshStudentData()
          refreshExamClassrooms()
        }}
      />

      {/* 削除確認モーダル */}
      <StudentRemovalConfirmModal
        examId={examId}
        isOpen={showRemovalConfirm}
        onClose={() => {
          setShowRemovalConfirm(false)
          setStudentsToRemove([])
        }}
        onConfirm={confirmStudentRemoval}
        studentsToRemove={studentsForRemovalData}
        placementByStudent={placementByStudent}
        deletionCounts={removalDeletionCounts}
        canConfirm={canConfirmStudentRemoval}
        refusalMessage={studentRemovalRefusalMessage}
      />
    </div>
  )
}
