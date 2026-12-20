"use client"

import { useMutation, useQuery } from "@tanstack/react-query"
import { FilePen } from "lucide-react"
import { useRouter } from "next/navigation"
import { useCallback, useId, useMemo, useState } from "react"

import { EntityListArchiveDialogs } from "@/components/common/entity-list/EntityListArchiveDialogs"
import { deleteFromEntityList } from "@/components/common/entity-list/entityListDeletion"
import {
  ENTITY_LIST_CREATE_PRIORITY,
  entityListBulkUnifiedExportAction,
  entityListToolbarActions,
} from "@/components/common/entity-list/entityListToolbarActions"
import { useEntityListArchive } from "@/components/common/entity-list/useEntityListArchive"
import { useEntityListControls } from "@/components/common/entity-list/useEntityListControls"
import { EntityListPage } from "@/components/common/EntityListPage"
import { Checkbox } from "@/components/ui/checkbox"
import { Label } from "@/components/ui/label"
import { useCurrentUser } from "@/contexts/CurrentUserContext"
import type { TagWithAllRelations } from "@/electron-src/lib/prisma/tag"
import { useDialogTarget } from "@/hooks/useDialogTarget"
import type { ListFilterAccessors } from "@/hooks/useListFilter"
import { getAnswerSheetStatus } from "@/lib/answerSheetStatus"
import {
  answerSheetBuilderWorkflowSteps,
  workflowStepHref,
} from "@/lib/shared/workflowSteps"
import {
  addTagToAnswerSheetDefinitionsMutation,
  findOrCreateTagMutation,
  tagListQuery,
} from "@/queries/tag"
import type { ASBDefinitionListItem } from "@/types/answerSheetBuilder.types"

import { CreateDefinitionButton } from "./components/list/CreateDefinitionButton"
import { DefinitionRowMenu } from "./components/list/DefinitionRowMenu"
import { DefinitionSummary } from "./components/list/DefinitionSummary"
import { DeleteDefinitionDialog } from "./components/list/DeleteDefinitionDialog"
import { TransferOwnerDialog } from "./components/list/TransferOwnerDialog"
import { useAnswerSheetDefinitions } from "./hooks/useAnswerSheetDefinitions"
import { useCreateDefinition } from "./hooks/useCreateDefinition"

/** 解答用紙一覧のフィルタ対象値（名前・説明・タグ名／タグ／使用日） */
const ASB_FILTER_ACCESSORS: ListFilterAccessors<ASBDefinitionListItem> = {
  searchTexts: (definition) => [
    definition.name,
    definition.description,
    ...(definition.tags ?? []).map((tag) => tag.name),
  ],
  tagIds: (definition) => (definition.tags ?? []).map((tag) => tag.id),
  // 日付範囲の絞り込みは列に出している日付＝使用日に合わせる
  // （以前は更新日時で絞っていて、列の「更新日時」と語だけが揃っていなかった）
  date: (definition) => definition.referenceDate ?? null,
  updatedAt: (definition) => definition.updatedAt ?? null,
}

/** 未取得のときに毎回新しい配列を作らないための空値 */
const EMPTY_TAGS: TagWithAllRelations[] = []

/**
 * 「全員の解答用紙を表示」の切り替え。
 *
 * id を部品の中の useId で作るのは、同じ要素が幅を測る控えの並び（OverflowToolbar）と
 * 本物の両方に描かれるため。呼び出し側で1つ作ると同じ id が2つ在り、文字を押すと
 * 控えのほう（inert）のチェックを掴んでしまう。
 * Checkbox はそれ自体が <label> なので外側を <label> で包まず、文字は htmlFor で結ぶ。
 */
function OwnerScopeToggle({
  isSelected,
  onChange,
}: {
  isSelected: boolean
  onChange: (isSelected: boolean) => void
}) {
  const checkboxId = useId()
  const checkboxLabelId = useId()
  return (
    <div className="flex items-center gap-2 text-sm whitespace-nowrap text-muted-foreground">
      <Checkbox
        id={checkboxId}
        aria-labelledby={checkboxLabelId}
        isSelected={isSelected}
        onChange={onChange}
      />
      <Label
        id={checkboxLabelId}
        htmlFor={checkboxId}
        className="cursor-pointer leading-normal font-normal"
      >
        全員の解答用紙を表示
      </Label>
    </div>
  )
}

export function AnswerSheetDefinitionList() {
  const currentUser = useCurrentUser()
  const router = useRouter()
  const {
    definitions,
    isLoading,
    deleteDefinition,
    isDeleting,
    duplicateDefinition,
  } = useAnswerSheetDefinitions(currentUser.id)
  const { createAndOpen, isCreating } = useCreateDefinition(currentUser.id)

  const { data: allTags = EMPTY_TAGS } = useQuery(tagListQuery())
  const definitionDeletion = useDialogTarget<ASBDefinitionListItem>()
  const [transferTarget, setTransferTarget] =
    useState<ASBDefinitionListItem | null>(null)
  const { mutateAsync: findOrCreateTag } = useMutation(
    findOrCreateTagMutation()
  )
  const { mutateAsync: addTagToDefinitions } = useMutation(
    addTagToAnswerSheetDefinitionsMutation()
  )
  /** 一覧には全員の解答用紙が載る。既定は自分が担当のものだけを出す */
  const [showAllOwners, setShowAllOwners] = useState(false)
  const archive = useEntityListArchive()
  const { importToolbarAction, openUnifiedExport } = archive

  const visibleDefinitions = useMemo(
    () =>
      showAllOwners
        ? definitions
        : definitions.filter(
            (definition) => definition.ownerId === currentUser.id
          ),
    [definitions, showAllOwners, currentUser.id]
  )

  /**
   * 一括操作の対象にできる行＝**自分が担当のものだけ**。
   *
   * タグ付けは他の編集と同じく担当の確認を通るので、他人の解答用紙を選んでも main が
   * 弾く。しかも一括の書き込みは「既に付いている」を飛ばすために失敗を握り潰すので、
   * **弾かれたことが利用者に伝わらない**。
   * 押す前に選べなくしておく。選んだ後に担当が変わったとき（同期で他の端末から届く）は、
   * `useEntityListControls` がその行を選択から落とす。
   */
  const isTaggable = useCallback(
    (definition: ASBDefinitionListItem) =>
      definition.ownerId === currentUser.id,
    [currentUser.id]
  )

  /** 選んだ解答用紙へ、既存のタグを保ったまま同じタグを足す */
  const assignTagToDefinitions = useCallback(
    async (tagName: string, definitionIds: string[]) => {
      const tag = await findOrCreateTag(tagName)
      await addTagToDefinitions({ definitionIds, tagId: tag.id })
    },
    [findOrCreateTag, addTagToDefinitions]
  )

  const { selectedIds, bulkTagAction, listProps } = useEntityListControls(
    visibleDefinitions,
    ASB_FILTER_ACCESSORS,
    {
      rowNoun: "解答用紙",
      searchPlaceholder: "名前・タグで検索",
      tagOptions: allTags,
      assignTag: assignTagToDefinitions,
      isSelectable: isTaggable,
    }
  )

  // ドロップダウン「編集」: 作成ページ（エディタ）へ直行
  const handleOpenEditor = useCallback(
    (id: string) => {
      router.push(
        workflowStepHref(
          `/answer-sheet-builder/${id}`,
          answerSheetBuilderWorkflowSteps,
          "01-edit"
        )
      )
    },
    [router]
  )

  const confirmDelete = async () => {
    const definition = definitionDeletion.target
    if (!definition) return
    await deleteFromEntityList({
      remove: () => deleteDefinition(definition.id),
      closeDialog: definitionDeletion.close,
      successMessage: "解答用紙を削除しました",
      entityName: definition.name,
    })
  }

  const actions = useMemo(() => {
    // 並びに出す姿と「…」の中の姿が同じもの。作るのは1回にして、幅を測る控えの
    // 並びと本物で同じ要素が使われるようにする
    const ownerScopeToggle = (
      <OwnerScopeToggle
        isSelected={showAllOwners}
        onChange={setShowAllOwners}
      />
    )

    return entityListToolbarActions({
      create: {
        id: "create",
        priority: ENTITY_LIST_CREATE_PRIORITY,
        node: (
          <CreateDefinitionButton
            onCreate={() => void createAndOpen()}
            isCreating={isCreating}
            variant="outline"
            size="sm"
            className="rounded-lg"
          >
            新規作成
          </CreateDefinitionButton>
        ),
        collapsedNode: (
          <CreateDefinitionButton
            onCreate={() => void createAndOpen()}
            isCreating={isCreating}
            variant="ghost"
            size="sm"
            className="w-full justify-start"
          >
            新規作成
          </CreateDefinitionButton>
        ),
      },
      archiveImport: importToolbarAction,
      filters: [
        {
          // 「誰の解答用紙を見るか」は絞り込みの一種なので、他の絞り込みと同じ側に置く
          id: "owner-scope",
          priority: 65,
          node: ownerScopeToggle,
          collapsedNode: ownerScopeToggle,
        },
      ],
      bulkTag: bulkTagAction,
      // 選べるのは担当の行だけなので、書き出しも担当の行だけになる（他人の解答用紙は
      // 行の「…」から1件ずつ書き出せる）
      bulk: [
        entityListBulkUnifiedExportAction({
          rootTable: "AsbDefinition",
          selectedIds,
          openUnifiedExport,
        }),
      ],
    })
  }, [
    bulkTagAction,
    createAndOpen,
    importToolbarAction,
    isCreating,
    openUnifiedExport,
    selectedIds,
    showAllOwners,
  ])

  return (
    <>
      <EntityListPage<ASBDefinitionListItem>
        {...listProps}
        title="解答用紙作成"
        totalCount={visibleDefinitions.length}
        isLoading={isLoading}
        name={(definition) => definition.name}
        summary={(definition) => (
          <DefinitionSummary
            definition={definition}
            currentUserId={currentUser.id}
          />
        )}
        dateLabel="使用日"
        referenceDate={(definition) => definition.referenceDate ?? null}
        updatedAt={(definition) => definition.updatedAt ?? null}
        overviewUrl={(definition) => `/answer-sheet-builder/${definition.id}`}
        nextStep={(definition) => {
          const status = getAnswerSheetStatus(definition)
          return { label: status.text, url: status.url }
        }}
        rowMenu={(definition) => (
          <DefinitionRowMenu
            definition={definition}
            isOwner={definition.ownerId === currentUser.id}
            onEdit={() => handleOpenEditor(definition.id)}
            onDuplicate={() => duplicateDefinition(definition.id)}
            onUnifiedExport={() =>
              openUnifiedExport({
                roots: { AsbDefinition: [definition.id] },
              })
            }
            onTransfer={() => setTransferTarget(definition)}
            onDelete={() => definitionDeletion.openWith(definition)}
          />
        )}
        actions={actions}
        selectionDisabledReason={(definition) =>
          isTaggable(definition)
            ? undefined
            : `担当は ${definition.ownerName} さんです`
        }
        empty={{
          icon: FilePen,
          message: showAllOwners
            ? "まだ解答用紙がありません"
            : "担当している解答用紙がありません",
          action: (
            <CreateDefinitionButton
              onCreate={() => void createAndOpen()}
              isCreating={isCreating}
              variant="outline"
            >
              最初の解答用紙を作成
            </CreateDefinitionButton>
          ),
        }}
        noMatchMessage="条件に一致する解答用紙がありません"
        sortStorageKey="answerSheetList-sort"
      />

      <TransferOwnerDialog
        definition={transferTarget}
        currentUserId={currentUser.id}
        onClose={() => setTransferTarget(null)}
      />

      <DeleteDefinitionDialog
        open={definitionDeletion.isOpen}
        onClose={definitionDeletion.close}
        definitionName={definitionDeletion.target?.name}
        onConfirm={confirmDelete}
        loading={isDeleting}
      />

      <EntityListArchiveDialogs archive={archive} />
    </>
  )
}
