"use client"

import { useMutation, useQuery } from "@tanstack/react-query"
import {
  Eye,
  FileSpreadsheet,
  FileText,
  RefreshCw,
  Search,
  Square,
  SquareCheckBig,
  Users,
} from "lucide-react"
import { useCallback, useId, useMemo, useState } from "react"

import { Combobox } from "@/components/common/Combobox"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { matchesSearchTerm } from "@/lib/searchText"
import {
  gradeReportSettingsQuery,
  gradeResultsQuery,
  updateGradeReportSettingsMutation,
} from "@/queries/grade"
import type { GradeReportSettings } from "@/types/gradeReport.types"
import { DEFAULT_GRADE_REPORT_SETTINGS } from "@/types/gradeReport.types"

import { ExcelExportTab } from "./ExcelExportTab"
import { generateGradeReportBatchHtml } from "./generateGradeReportHtml"
import { GradeExcelPreview } from "./GradeExcelPreview"
import { useExportComparisons } from "./hooks/useExportComparisons"
import { IndividualReportTab } from "./IndividualReportTab"
import { PreviewPane } from "./PreviewPane"
import type { GradeExportTabType } from "./types"

interface ExportContainerProps {
  gradeId: string
}

export function ExportContainer({ gradeId }: ExportContainerProps) {
  const studentLabelIdPrefix = useId()
  const {
    data: result = null,
    isPending: loading,
    error: queryError,
    refetch,
  } = useQuery(gradeResultsQuery(gradeId))
  const { data: reportSettingsRow } = useQuery(
    gradeReportSettingsQuery(gradeId)
  )
  const { mutate: updateReportSettings } = useMutation(
    updateGradeReportSettingsMutation(gradeId)
  )

  // 出力に載せる比較（Excel の列と通知書の記号が同じ選択を使う）
  const {
    comparisons,
    isComparisonExported,
    setComparisonExported,
    comparisonMarks,
    excelComparisonColumns,
    isPending: comparisonsPending,
  } = useExportComparisons(gradeId, result)

  const error = queryError?.message ?? null
  const recalculate = () => {
    void refetch()
  }

  // 生徒選択（共有ステート）。null は「まだ触っていない」= 全員選択の意味
  const [selectedStudentsState, setSelectedStudentsState] =
    useState<Set<string> | null>(null)
  const [searchTerm, setSearchTerm] = useState("")
  const [selectedClassroom, setSelectedClassroom] = useState<string>("__all__")
  const [selectionTab, setSelectionTab] = useState<"selection" | "preview">(
    "selection"
  )
  const [previewStudentIdState, setPreviewStudentId] = useState("")

  /**
   * 個人成績通知書の設定は DB の行そのもの。手元の state へ写さず、変えたらその場で
   * 書く（写すと「画面には出ているが DB は古い」窓ができる）。行がまだ無ければ既定。
   */
  const reportSettings: GradeReportSettings =
    reportSettingsRow ?? DEFAULT_GRADE_REPORT_SETTINGS

  // 書くのは**変えた列だけ**。まるごと送ると、続けて2つ変えたときに先の1つが消える
  const changeReportSettings = useCallback(
    (values: Partial<GradeReportSettings>) => updateReportSettings(values),
    [updateReportSettings]
  )

  // 出力タブ
  const [exportTab, setExportTab] = useState<GradeExportTabType>("excel")

  const studentsRef = useMemo(() => result?.students ?? [], [result])

  // 初期状態（未操作）は全員選択・先頭生徒プレビューとして算出で表現する
  const selectedStudents = useMemo(
    () =>
      selectedStudentsState ??
      new Set(studentsRef.map((student) => student.studentId)),
    [selectedStudentsState, studentsRef]
  )
  const previewStudentId =
    previewStudentIdState || (studentsRef[0]?.studentId ?? "")

  const classNames = useMemo(() => {
    const names = new Set<string>()
    for (const student of studentsRef) {
      if (student.className) names.add(student.className)
    }
    return Array.from(names).sort()
  }, [studentsRef])

  const filteredStudents = useMemo(() => {
    return studentsRef.filter((student) => {
      if (
        selectedClassroom !== "__all__" &&
        student.className !== selectedClassroom
      )
        return false
      if (
        !matchesSearchTerm(searchTerm, [
          `${student.lastName}${student.firstName}`,
          student.studentNumber,
        ])
      )
        return false
      return true
    })
  }, [studentsRef, selectedClassroom, searchTerm])

  const selectAllFiltered = () => {
    const ids = filteredStudents.map((student) => student.studentId)
    setSelectedStudentsState(new Set([...selectedStudents, ...ids]))
  }

  const deselectAllFiltered = () => {
    const filteredIds = new Set(
      filteredStudents.map((student) => student.studentId)
    )
    setSelectedStudentsState(
      new Set([...selectedStudents].filter((id) => !filteredIds.has(id)))
    )
  }

  const toggleStudent = (id: string) => {
    const next = new Set(selectedStudents)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setSelectedStudentsState(next)
  }

  const selectedStudentIds = useMemo(() => {
    return studentsRef
      .filter((student) => selectedStudents.has(student.studentId))
      .map((student) => student.studentId)
  }, [studentsRef, selectedStudents])

  const previewStudentOptions = useMemo(
    () =>
      studentsRef
        .filter((student) => selectedStudents.has(student.studentId))
        .map((student) => ({
          value: student.studentId,
          label: `${student.attendanceNumber ?? "-"} ${student.lastName} ${student.firstName}${student.className ? ` (${student.className})` : ""}`,
          keywords: [student.studentNumber],
        })),
    [studentsRef, selectedStudents]
  )

  const previewHtml = useMemo(() => {
    if (!result || !previewStudentId || exportTab !== "individual-report")
      return ""
    return generateGradeReportBatchHtml(
      result,
      [previewStudentId],
      reportSettings,
      comparisonMarks
    )
  }, [result, previewStudentId, reportSettings, exportTab, comparisonMarks])

  // ─── ローディング / エラー ───────────────────────────────────────
  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <p className="text-muted-foreground">成績データを読み込み中...</p>
      </div>
    )
  }
  if (error) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2">
        <p className="text-destructive">{error}</p>
        <Button variant="outline" onPress={recalculate}>
          <RefreshCw className="mr-2 h-4 w-4" />
          再計算
        </Button>
      </div>
    )
  }
  if (!result) return null

  // ─── メインレイアウト ────────────────────────────────────────────
  // ExportMainView と同じ構造:
  //   root: flex h-full flex-col
  //   header: shrink-0
  //   content wrapper: min-h-0 flex-1 (padding はここ)
  //   grid: h-full  ← グリッドセルが h-full を使うために必須
  //   grid cells: h-full min-h-0
  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* ヘッダー */}
      <div className="flex shrink-0 items-center justify-between border-b px-6 py-4">
        <div>
          <h2 className="text-lg font-semibold">出力: {result.gradeName}</h2>
          <p className="text-sm text-muted-foreground">
            {result.classNames.join("、") || "学級未登録"} /{" "}
            {result.students.length}名
          </p>
        </div>
        <Button variant="outline" size="sm" onPress={recalculate}>
          <RefreshCw className="mr-2 h-4 w-4" />
          再計算
        </Button>
      </div>

      {/* コンテンツ: padding はここに集約 */}
      <div className="min-h-0 flex-1 p-6">
        <div className="grid h-full grid-cols-1 grid-rows-[1fr] gap-6 lg:grid-cols-2">
          {/* ───── 左列: 生徒選択 + プレビュー ───── */}
          <div className="h-full min-h-0">
            <Tabs
              selectedKey={selectionTab}
              onSelectionChange={(key) => {
                if (key === "selection" || key === "preview") {
                  setSelectionTab(key)
                }
              }}
              className="flex h-full flex-col rounded-lg border p-4"
            >
              <TabsList className="mb-2 grid w-full shrink-0 grid-cols-2">
                <TabsTrigger id="selection" className="gap-1">
                  <Users className="h-4 w-4" />
                  生徒選択
                </TabsTrigger>
                <TabsTrigger id="preview" className="gap-1">
                  <Eye className="h-4 w-4" />
                  プレビュー
                </TabsTrigger>
              </TabsList>

              {/* ── 生徒選択タブ ── */}
              <TabsContent
                id="selection"
                className="mt-0 flex min-h-0 flex-1 flex-col"
              >
                <div className="mb-2 shrink-0">
                  <div className="relative">
                    <Search className="absolute top-1/2 left-2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      placeholder="名前または学籍番号で検索"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="h-8 pl-8 text-sm"
                    />
                  </div>
                </div>

                <div className="mb-2 flex shrink-0 items-center justify-between">
                  {classNames.length > 1 && (
                    <Select
                      value={selectedClassroom}
                      onChange={(key) => {
                        if (key !== null) setSelectedClassroom(String(key))
                      }}
                      aria-label="学級"
                    >
                      <SelectTrigger className="h-8 w-32 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem id="__all__">全学級</SelectItem>
                        {classNames.map((name) => (
                          <SelectItem key={name} id={name}>
                            {name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                  <div className="flex gap-1.5">
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 text-xs"
                      onPress={selectAllFiltered}
                    >
                      <SquareCheckBig className="mr-1 h-3 w-3" />
                      全選択
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 text-xs"
                      onPress={deselectAllFiltered}
                    >
                      <Square className="mr-1 h-3 w-3" />
                      全解除
                    </Button>
                  </div>
                </div>

                {/* 生徒リスト（このdivだけスクロール） */}
                <div className="flex min-h-0 flex-1 flex-col">
                  <div className="mb-1 flex shrink-0 items-center justify-between text-xs text-muted-foreground">
                    <span>生徒一覧</span>
                    <span>
                      {selectedStudents.size}人選択中 /{" "}
                      {filteredStudents.length}人表示中
                    </span>
                  </div>
                  <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto rounded-md border p-1.5">
                    {filteredStudents.map((student) => (
                      <div
                        key={student.studentId}
                        className="flex items-center space-x-2 rounded p-1 hover:bg-muted"
                      >
                        <Checkbox
                          id={`student-${student.studentId}`}
                          aria-labelledby={`${studentLabelIdPrefix}-${student.studentId}`}
                          isSelected={selectedStudents.has(student.studentId)}
                          onChange={() => toggleStudent(student.studentId)}
                          className="h-4 w-4"
                        />
                        <Label
                          id={`${studentLabelIdPrefix}-${student.studentId}`}
                          htmlFor={`student-${student.studentId}`}
                          className="flex-1 cursor-pointer"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs">
                              {student.lastName} {student.firstName}
                            </span>
                            <div className="flex items-center gap-1">
                              {student.attendanceNumber != null && (
                                <span className="rounded bg-muted px-1 text-xs text-muted-foreground">
                                  {student.attendanceNumber}
                                </span>
                              )}
                              {student.className && (
                                <span className="text-xs text-muted-foreground">
                                  {student.className}
                                </span>
                              )}
                            </div>
                          </div>
                        </Label>
                      </div>
                    ))}
                  </div>
                </div>
              </TabsContent>

              {/* ── プレビュータブ ── */}
              <TabsContent
                id="preview"
                className="mt-0 flex min-h-0 flex-1 flex-col"
              >
                {exportTab === "excel" ? (
                  selectedStudentIds.length === 0 ? (
                    <div className="flex min-h-0 flex-1 items-center justify-center rounded-md border bg-gray-100">
                      <p className="text-sm text-muted-foreground">
                        生徒を選択してください
                      </p>
                    </div>
                  ) : (
                    <div className="min-h-0 flex-1 overflow-auto rounded-md border p-2">
                      <GradeExcelPreview
                        result={result}
                        selectedStudentIds={selectedStudentIds}
                        comparisonColumns={excelComparisonColumns}
                      />
                    </div>
                  )
                ) : selectedStudentIds.length === 0 ? (
                  <div className="flex min-h-0 flex-1 items-center justify-center rounded-md border bg-gray-100">
                    <p className="text-sm text-muted-foreground">
                      生徒を選択してください
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="mb-2 flex shrink-0 items-center gap-2">
                      <Label className="shrink-0 text-xs">生徒:</Label>
                      <Combobox
                        options={previewStudentOptions}
                        value={previewStudentId}
                        onValueChange={setPreviewStudentId}
                        placeholder="生徒を選択"
                        searchPlaceholder="氏名・番号・学級で検索"
                        emptyText="該当する生徒がいません"
                        aria-label="プレビューする生徒"
                        className="h-8 min-w-0 text-xs"
                      />
                    </div>
                    {previewHtml && <PreviewPane html={previewHtml} />}
                  </>
                )}
              </TabsContent>
            </Tabs>
          </div>

          {/* ───── 右列: 出力設定 ───── */}
          {/* overflow-y-auto で設定が長くなっても右列だけスクロール */}
          <div className="h-full min-h-0 overflow-y-auto">
            <div className="rounded-lg border p-4">
              <Tabs
                selectedKey={exportTab}
                onSelectionChange={(key) => {
                  if (key === "excel" || key === "individual-report") {
                    setExportTab(key)
                  }
                }}
              >
                <TabsList className="mb-4 w-full">
                  <TabsTrigger
                    id={"excel" satisfies GradeExportTabType}
                    className="flex-1"
                  >
                    <FileSpreadsheet className="mr-1.5 h-4 w-4" />
                    Excel出力
                  </TabsTrigger>
                  <TabsTrigger
                    id={"individual-report" satisfies GradeExportTabType}
                    className="flex-1"
                  >
                    <FileText className="mr-1.5 h-4 w-4" />
                    個人成績通知書
                  </TabsTrigger>
                </TabsList>

                <TabsContent
                  id={"excel" satisfies GradeExportTabType}
                  className="mt-0"
                >
                  <ExcelExportTab
                    gradeId={gradeId}
                    selectedStudentIds={selectedStudentIds}
                    gradeItems={result.gradeItems}
                    comparisons={comparisons}
                    isComparisonExported={isComparisonExported}
                    onComparisonExportedChange={setComparisonExported}
                    comparisonColumns={excelComparisonColumns}
                    comparisonsPending={comparisonsPending}
                  />
                </TabsContent>

                <TabsContent
                  id={"individual-report" satisfies GradeExportTabType}
                  className="mt-0"
                >
                  <IndividualReportTab
                    result={result}
                    selectedStudentIds={selectedStudentIds}
                    comparisonMarks={comparisonMarks}
                    comparisonsPending={comparisonsPending}
                    options={reportSettings}
                    onOptionsChange={changeReportSettings}
                  />
                </TabsContent>
              </Tabs>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
