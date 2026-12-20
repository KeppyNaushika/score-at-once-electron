"use client"

import { ConfirmationTitleRow } from "@/components/common/ConfirmationTitleRow"
import {
  VegaNonReactAriaTable,
  VegaNonReactAriaTableBody,
  VegaNonReactAriaTableCell,
  VegaNonReactAriaTableHead,
  VegaNonReactAriaTableHeader,
  VegaNonReactAriaTableRow,
} from "@/components/common/VegaNonReactAriaTable"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { buildGradeLockMessage, isFrozenDataSource } from "@/lib/gradeLock"
import {
  GRADE_DATA_SOURCE_TYPE_LABEL,
  type UsingGradeDataSource,
} from "@/lib/shared/gradeReferenceMessages"
import { toGradeDataSourceType } from "@/types/grade.types"

interface GradeLockDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** ロックしているものを言う主語（「この試験」「この資料」） */
  subject: string
  /** この試験・資料を使っているデータソース */
  dataSources: UsingGradeDataSource[]
  /** 「編集する」で確認したとき */
  onUnlock: () => void
}

/**
 * ロックを解除する前の確認。どの成績算出のどの項目で使われているかと、変えると
 * その成績の点数が変わることを見せる。
 *
 * 解除は試験・資料単位で、その中にいる間（タブを移っても）続く（`GradeLockProvider`）。
 */
export function GradeLockDialog({
  open,
  onOpenChange,
  subject,
  dataSources,
  onUnlock,
}: GradeLockDialogProps) {
  const message = buildGradeLockMessage(subject, dataSources)
  return (
    <AlertDialog
      isOpen={open}
      onOpenChange={onOpenChange}
      className="data-[size=default]:sm:max-w-2xl"
    >
      <AlertDialogHeader>
        <ConfirmationTitleRow variant="warning" icon="lock">
          <AlertDialogTitle>成績算出で使われています</AlertDialogTitle>
        </ConfirmationTitleRow>
        <AlertDialogDescription>{message.lead}</AlertDialogDescription>
      </AlertDialogHeader>
      {/* 成績算出ごとに、成績評価項目とデータソースを表で並べる */}
      <div className="max-h-72 scroll-fade space-y-3 overflow-y-auto">
        {message.groups.map((group) => (
          <section
            key={group.grade.id}
            className="overflow-hidden rounded-md border border-amber-200 dark:border-amber-900"
          >
            <h3 className="bg-amber-50 px-3 py-1.5 text-sm font-medium text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              {group.grade.name}
            </h3>
            <VegaNonReactAriaTable>
              <VegaNonReactAriaTableHeader className="text-xs">
                <VegaNonReactAriaTableRow className="hover:bg-transparent">
                  <VegaNonReactAriaTableHead className="h-auto bg-transparent px-3 py-1 font-normal text-muted-foreground">
                    成績評価項目
                  </VegaNonReactAriaTableHead>
                  <VegaNonReactAriaTableHead className="h-auto bg-transparent px-3 py-1 font-normal text-muted-foreground">
                    データソース
                  </VegaNonReactAriaTableHead>
                  <VegaNonReactAriaTableHead className="h-auto bg-transparent px-3 py-1 font-normal text-muted-foreground">
                    種類
                  </VegaNonReactAriaTableHead>
                </VegaNonReactAriaTableRow>
              </VegaNonReactAriaTableHeader>
              <VegaNonReactAriaTableBody>
                {group.dataSources.map((dataSource) => (
                  <VegaNonReactAriaTableRow key={dataSource.id}>
                    <VegaNonReactAriaTableCell className="px-3 py-1">
                      {dataSource.gradeItem.name}
                      {isFrozenDataSource(dataSource) && (
                        <span className="ml-1.5 rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                          固定済み
                        </span>
                      )}
                    </VegaNonReactAriaTableCell>
                    <VegaNonReactAriaTableCell className="px-3 py-1 whitespace-normal">
                      {dataSource.name}
                    </VegaNonReactAriaTableCell>
                    <VegaNonReactAriaTableCell className="px-3 py-1 text-muted-foreground">
                      {
                        GRADE_DATA_SOURCE_TYPE_LABEL[
                          toGradeDataSourceType(dataSource.type)
                        ]
                      }
                    </VegaNonReactAriaTableCell>
                  </VegaNonReactAriaTableRow>
                ))}
              </VegaNonReactAriaTableBody>
            </VegaNonReactAriaTable>
          </section>
        ))}
      </div>
      {message.frozenNote && (
        <p className="text-sm text-muted-foreground">{message.frozenNote}</p>
      )}
      <p className="text-sm text-muted-foreground">
        「編集する」を押すと、{subject}
        を離れるまで、どのタブでも編集できます。
      </p>
      <AlertDialogFooter>
        <AlertDialogCancel>キャンセル</AlertDialogCancel>
        <AlertDialogAction onPress={onUnlock}>編集する</AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialog>
  )
}
