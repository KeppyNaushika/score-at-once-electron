"use client"

import type { DragEndEvent } from "@dnd-kit/core"
import { skipToken, useQuery } from "@tanstack/react-query"
import { Plus, Trash } from "lucide-react"
import { type ReactNode, useMemo, useState } from "react"

import {
  DragHandle,
  SortableTableProvider,
  useSortableRow,
} from "@/components/common/sortable-table"
import { TooltipButton } from "@/components/common/TooltipButton"
import {
  VegaNonReactAriaTable,
  VegaNonReactAriaTableBody,
  VegaNonReactAriaTableCell,
  VegaNonReactAriaTableHead,
  VegaNonReactAriaTableHeader,
  VegaNonReactAriaTableRow,
} from "@/components/common/VegaNonReactAriaTable"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { useDialogTarget } from "@/hooks/useDialogTarget"
import { queryKeys } from "@/lib/queryKeys"
import type { ConfirmedDeletionCount } from "@/types/deletionConfirmation.types"
import type { ClassroomWithMembershipRows } from "@/types/prismaExtensions"

import { ClassroomRemovalDialog } from "./ClassroomRemovalDialog"
import type {
  ClassroomRemovalMode,
  ClassroomRosterEntry,
  ClassroomRosterFlagColumn,
} from "./types"

interface ClassroomRosterManagerProps {
  /**
   * この学級一覧が誰のものか（試験id・成績id・資料id）。
   *
   * **候補のキャッシュはこれで区切る。** 木の中の位置（`useId`）で区切ると、別の
   * 試験の同じ画面へ移ったときに同じキーになり、前の候補が出る。
   */
  scopeId: string
  entries: ClassroomRosterEntry[]
  /** エンティティ固有のフラグ列（試験=再採番1列、成績/資料=なし） */
  flagColumns?: ClassroomRosterFlagColumn[]
  removalMode: ClassroomRemovalMode
  description?: ReactNode
  emptyHint?: ReactNode
  /**
   * 追加候補の学級を取得。省略時は追加ダイアログを出さない
   * （成績/資料は別途 StudentAddPanel が学級追加を担うため省略する）。
   */
  fetchAvailableClassrooms?: () => Promise<ClassroomWithMembershipRows[]>
  /** 学級を追加。{@link fetchAvailableClassrooms} と対で指定する */
  onAddClassrooms?: (classroomIds: string[]) => Promise<void>
  /**
   * order並び替え（D&D）。離した時点で1回だけ呼ぶ。
   *
   * 失敗は throw で伝える。利用者への知らせは中央のトースト
   * （`queries/queryClient.ts` の `MutationCache.onError`）が出す。
   */
  onReorder: (orderedIds: string[]) => Promise<void>
  /**
   * 削除実行（deleteStudents=trueで専属生徒も削除）。
   * 利用者に見せた件数を添えて渡す（消す直前に main が数え直す。段階26）
   */
  onRemove: (
    entry: ClassroomRosterEntry,
    deleteStudents: boolean,
    confirmedCounts: ConfirmedDeletionCount[]
  ) => Promise<void>
  /** can-delete-students モードで、巻き添えになるものを数える */
  fetchRemovalPreview?: (
    entry: ClassroomRosterEntry
  ) => Promise<ConfirmedDeletionCount[]>
  /** 専属生徒を削除したときに連動して消えるもの（最終確認に列挙する） */
  deletionLosses?: string[]
  /** 専属生徒を削除するときの最終確認に添える注意（null・未指定なら出さない） */
  removalWarning?: string | null
  /**
   * 変更後に親へ再読込を通知。
   *
   * **読み直しが終わるまでを解決に含めて返すこと。** 並べ替えは、これが解決した時点で
   * 手元の並びを捨てて `entries` の並びへ戻る（省略すると読み直す口が無いので、
   * 離した並びはそのまま `entries` の並びへ戻る）。
   */
  onChanged?: () => void | Promise<void>
  /** 追加ダイアログの外部制御（任意） */
  showAddDialog?: boolean
  onShowAddDialogChange?: (open: boolean) => void
}

interface ClassroomRowProps {
  entry: ClassroomRosterEntry
  flagColumns: ClassroomRosterFlagColumn[]
  onRemove: (entry: ClassroomRosterEntry) => void
}

/** 並び替え以外の共通セル（学級名・学年・生徒数・フラグ・削除） */
function ClassroomRowCells({
  entry,
  flagColumns,
  onRemove,
}: ClassroomRowProps) {
  return (
    <>
      <VegaNonReactAriaTableCell className="font-medium">
        {entry.name}
        {entry.classroomCode && (
          <span className="ml-2 text-xs text-muted-foreground">
            ({entry.classroomCode})
          </span>
        )}
      </VegaNonReactAriaTableCell>
      <VegaNonReactAriaTableCell>
        {entry.grade ? `${entry.grade}年` : "-"}
      </VegaNonReactAriaTableCell>
      <VegaNonReactAriaTableCell className="text-center">
        {entry.studentCount}名
      </VegaNonReactAriaTableCell>
      {flagColumns.map((flagColumn) => (
        <VegaNonReactAriaTableCell key={flagColumn.key} className="text-center">
          <Checkbox
            aria-label={`${entry.name} の ${flagColumn.label}`}
            isSelected={flagColumn.checked(entry)}
            onChange={(isSelected) => flagColumn.onChange(entry, isSelected)}
          />
        </VegaNonReactAriaTableCell>
      ))}
      <VegaNonReactAriaTableCell>
        <TooltipButton
          label="学級の対応付けを解除"

          variant="ghost"
          size="icon"
          onPress={() => onRemove(entry)}
        >
          <Trash className="h-4 w-4 text-destructive" />
        </TooltipButton>
      </VegaNonReactAriaTableCell>
    </>
  )
}

/** D&D対応の行（SortableTableProvider の内側でのみ使う） */
function SortableClassroomRow(props: ClassroomRowProps) {
  const { setNodeRef, style, dragHandleProps } = useSortableRow(props.entry.id)
  return (
    <VegaNonReactAriaTableRow ref={setNodeRef} style={style}>
      <VegaNonReactAriaTableCell>
        <DragHandle dragHandleProps={dragHandleProps} />
      </VegaNonReactAriaTableCell>
      <ClassroomRowCells {...props} />
    </VegaNonReactAriaTableRow>
  )
}

/**
 * 学級登録の共通管理コンポーネント（試験・成績・資料で共用）。
 *
 * 登録一覧の表示・order並び替え（任意）・追加ダイアログ・削除（2段階モーダル内包）を提供する。
 * 試験固有の「再採番」フラグ等は {@link ClassroomRosterFlagColumn} で差し込む。
 */
/** 未取得のときに毎回新しい配列を作らないための空値 */
const EMPTY_AVAILABLE_CLASSROOMS: ClassroomWithMembershipRows[] = []

export function ClassroomRosterManager({
  scopeId,
  entries,
  flagColumns = [],
  removalMode,
  description,
  emptyHint,
  fetchAvailableClassrooms,
  onAddClassrooms,
  onReorder,
  onRemove,
  fetchRemovalPreview,
  deletionLosses,
  removalWarning,
  onChanged,
  showAddDialog: externalShowAddDialog,
  onShowAddDialogChange,
}: ClassroomRosterManagerProps) {
  const [internalShowAddDialog, setInternalShowAddDialog] = useState(false)
  /**
   * 離した時点の並び（学級 id の列）。書き込みと読み直しが終わるまでの間だけ持つ。
   *
   * **楽観更新ではない。** キャッシュにも親の状態にも何も書かず、読み直しが返ったら
   * 捨てる。これが無いと、指を離してから読み直しが返るまでの間だけ行が元の位置へ
   * 戻り、その後もう一度動く（ドラッグ操作の見た目が途切れる）。
   */
  const [droppedEntryIds, setDroppedEntryIds] = useState<string[] | null>(null)
  const [selectedClassroomIds, setSelectedClassroomIds] = useState<Set<string>>(
    new Set()
  )
  const [adding, setAdding] = useState(false)
  const classroomRemoval = useDialogTarget<ClassroomRosterEntry>()

  const addEnabled =
    fetchAvailableClassrooms !== undefined && onAddClassrooms !== undefined
  const showAddDialog = externalShowAddDialog ?? internalShowAddDialog
  const setShowAddDialog = onShowAddDialogChange ?? setInternalShowAddDialog

  const localEntries = useMemo(() => {
    if (!droppedEntryIds) return entries
    // 離した並びを見せる。学級が増減していたら（他の教員の変更が入った等）諦めて
    // 渡された並びに従う（欠けた学級を落として見せると、無いものを並べたことになる）
    const entryById = new Map(entries.map((entry) => [entry.id, entry]))
    const droppedEntries = droppedEntryIds.flatMap(
      (droppedEntryId) => entryById.get(droppedEntryId) ?? []
    )
    return droppedEntries.length === entries.length ? droppedEntries : entries
  }, [entries, droppedEntryIds])

  // 候補は追加ダイアログを開いている間だけ取る（閉じている間は問い合わせない）
  const { data: availableClassrooms = EMPTY_AVAILABLE_CLASSROOMS } = useQuery({
    queryKey: queryKeys.roster.availableClassrooms(scopeId),
    queryFn:
      showAddDialog && fetchAvailableClassrooms
        ? () => fetchAvailableClassrooms()
        : skipToken,
  })

  // ダイアログを開き直したら選択を捨てる。前回の選択が残っていると、
  // 開いた瞬間に身に覚えのない学級が選ばれて見える。
  // effect ではなくレンダー中に畳む（開いた直後の1フレームに古い選択を出さない）
  const [lastShowAddDialog, setLastShowAddDialog] = useState(showAddDialog)
  if (showAddDialog !== lastShowAddDialog) {
    setLastShowAddDialog(showAddDialog)
    if (showAddDialog) setSelectedClassroomIds(new Set())
  }

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return

    const oldIndex = localEntries.findIndex((entry) => entry.id === active.id)
    const newIndex = localEntries.findIndex((entry) => entry.id === over.id)
    if (oldIndex < 0 || newIndex < 0) return

    const newOrder = [...localEntries]
    const [removed] = newOrder.splice(oldIndex, 1)
    newOrder.splice(newIndex, 0, removed)

    // 離した並びを見せたまま書きに行き、書けても書けなくても読み直してから
    // 手元の並びを捨てる（表示は必ず DB から返ってきた並びになる）
    setDroppedEntryIds(newOrder.map((entry) => entry.id))
    try {
      await onReorder(newOrder.map((entry) => entry.id))
    } catch (error) {
      // ここで握るのは、dnd-kit の onDragEnd が Promise を受け取らないため。
      // 利用者への知らせはトーストが出しているので、痕跡だけ残す
      console.error("Failed to reorder classrooms:", error)
    } finally {
      await onChanged?.()
      setDroppedEntryIds(null)
    }
  }

  const handleAddClassrooms = async () => {
    if (selectedClassroomIds.size === 0 || !onAddClassrooms) return
    setAdding(true)
    try {
      await onAddClassrooms([...selectedClassroomIds])
      setShowAddDialog(false)
      onChanged?.()
    } catch (err) {
      console.error("Failed to add classrooms:", err)
    } finally {
      setAdding(false)
    }
  }

  const toggleClassroomSelection = (classroomId: string) => {
    setSelectedClassroomIds((prev) => {
      const next = new Set(prev)
      if (next.has(classroomId)) next.delete(classroomId)
      else next.add(classroomId)
      return next
    })
  }

  const body = (
    <VegaNonReactAriaTable>
      <VegaNonReactAriaTableHeader>
        <VegaNonReactAriaTableRow>
          <VegaNonReactAriaTableHead className="w-12.5"></VegaNonReactAriaTableHead>
          <VegaNonReactAriaTableHead>学級名</VegaNonReactAriaTableHead>
          <VegaNonReactAriaTableHead>学年</VegaNonReactAriaTableHead>
          <VegaNonReactAriaTableHead className="text-center">
            生徒数
          </VegaNonReactAriaTableHead>
          {flagColumns.map((flagColumn) => (
            <VegaNonReactAriaTableHead
              key={flagColumn.key}
              className="text-center"
            >
              {flagColumn.header}
            </VegaNonReactAriaTableHead>
          ))}
          <VegaNonReactAriaTableHead className="w-20"></VegaNonReactAriaTableHead>
        </VegaNonReactAriaTableRow>
      </VegaNonReactAriaTableHeader>
      <VegaNonReactAriaTableBody>
        {localEntries.map((entry) => (
          <SortableClassroomRow
            key={entry.id}
            entry={entry}
            flagColumns={flagColumns}
            onRemove={classroomRemoval.openWith}
          />
        ))}
      </VegaNonReactAriaTableBody>
    </VegaNonReactAriaTable>
  )

  return (
    <div className="space-y-4">
      {description && (
        <p className="text-sm text-muted-foreground">{description}</p>
      )}

      {localEntries.length === 0 ? (
        <div className="rounded-md border py-8 text-center text-muted-foreground">
          <p>学級が対応付けられていません</p>
          {emptyHint && <p className="mt-1 text-sm">{emptyHint}</p>}
        </div>
      ) : (
        <div className="rounded-md border">
          <SortableTableProvider
            items={localEntries.map((entry) => entry.id)}
            onDragEnd={handleDragEnd}
          >
            {body}
          </SortableTableProvider>
        </div>
      )}

      {/* 削除確認（2段階モーダルを内包） */}
      <ClassroomRemovalDialog
        open={classroomRemoval.isOpen}
        entry={classroomRemoval.target}
        mode={removalMode}
        fetchRemovalPreview={fetchRemovalPreview}
        deletionLosses={deletionLosses}
        removalWarning={removalWarning}
        onConfirm={async (entry, deleteStudents, confirmedCounts) => {
          await onRemove(entry, deleteStudents, confirmedCounts)
          onChanged?.()
        }}
        onClose={classroomRemoval.close}
      />

      {/* 学級追加ダイアログ（add無効時は出さない） */}
      <Dialog
        isOpen={addEnabled && showAddDialog}
        onOpenChange={setShowAddDialog}
        className="max-w-lg"
      >
        <DialogHeader>
          <DialogTitle>学級を対応付ける</DialogTitle>
          <DialogDescription>
            対応付ける学級を選択してください。
          </DialogDescription>
        </DialogHeader>

        {availableClassrooms.length === 0 ? (
          <div className="py-8 text-center text-muted-foreground">
            <p>対応付けられる学級がありません</p>
            <p className="mt-1 text-sm">
              「学級管理」から新しい学級を作成してください
            </p>
          </div>
        ) : (
          <div className="max-h-100 overflow-auto">
            <VegaNonReactAriaTable>
              <VegaNonReactAriaTableHeader>
                <VegaNonReactAriaTableRow>
                  <VegaNonReactAriaTableHead className="w-12.5"></VegaNonReactAriaTableHead>
                  <VegaNonReactAriaTableHead>学級名</VegaNonReactAriaTableHead>
                  <VegaNonReactAriaTableHead>学年</VegaNonReactAriaTableHead>
                  <VegaNonReactAriaTableHead className="text-center">
                    生徒数
                  </VegaNonReactAriaTableHead>
                </VegaNonReactAriaTableRow>
              </VegaNonReactAriaTableHeader>
              <VegaNonReactAriaTableBody>
                {availableClassrooms.map((availableClassroom) => (
                  <VegaNonReactAriaTableRow
                    key={availableClassroom.id}
                    className={`cursor-pointer ${
                      selectedClassroomIds.has(availableClassroom.id)
                        ? "bg-accent"
                        : ""
                    }`}
                    onClick={() =>
                      toggleClassroomSelection(availableClassroom.id)
                    }
                  >
                    <VegaNonReactAriaTableCell
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Checkbox
                        isSelected={selectedClassroomIds.has(
                          availableClassroom.id
                        )}
                        onChange={() =>
                          toggleClassroomSelection(availableClassroom.id)
                        }
                        aria-label={`${availableClassroom.name}を選択`}
                      />
                    </VegaNonReactAriaTableCell>
                    <VegaNonReactAriaTableCell className="font-medium">
                      {availableClassroom.name}
                      {availableClassroom.classroomCode && (
                        <span className="ml-2 text-xs text-muted-foreground">
                          ({availableClassroom.classroomCode})
                        </span>
                      )}
                    </VegaNonReactAriaTableCell>
                    <VegaNonReactAriaTableCell>
                      {availableClassroom.grade
                        ? `${availableClassroom.grade}年`
                        : "-"}
                    </VegaNonReactAriaTableCell>
                    <VegaNonReactAriaTableCell className="text-center">
                      {availableClassroom.memberships.length}名
                    </VegaNonReactAriaTableCell>
                  </VegaNonReactAriaTableRow>
                ))}
              </VegaNonReactAriaTableBody>
            </VegaNonReactAriaTable>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onPress={() => setShowAddDialog(false)}>
            キャンセル
          </Button>
          <Button
            onPress={handleAddClassrooms}
            isDisabled={selectedClassroomIds.size === 0 || adding}
          >
            <Plus className="mr-2 h-4 w-4" />
            {adding
              ? "対応付け中..."
              : `${selectedClassroomIds.size}件を対応付ける`}
          </Button>
        </DialogFooter>
      </Dialog>
    </div>
  )
}
