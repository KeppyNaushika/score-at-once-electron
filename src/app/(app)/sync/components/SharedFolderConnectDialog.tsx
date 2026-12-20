"use client"

import { ConfirmationTitleRow } from "@/components/common/ConfirmationTitleRow"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import type { SharedFolderInspection } from "@/electron-src/lib/sync/sharedFolder"
import type { SharedFolderConnectAction } from "@/electron-src/lib/sync/storageModeService"

/** 選んだ共有フォルダと、それを見た結果 */
export interface InspectedSharedFolder {
  sharedFolderPath: string
  inspection: SharedFolderInspection
}

interface SharedFolderConnectDialogProps {
  inspected: InspectedSharedFolder | null
  /** このPCで登録済みの共有フォルダの識別 id（合流でなく、パスの書き換えになる） */
  knownSharedFolderIds: string[]
  isConnecting: boolean
  onConnect: (action: SharedFolderConnectAction) => void
  onClose: () => void
}

/**
 * 共有フォルダを選んだあとの確認。
 *
 * - 空の共有フォルダ: ローカルのデータを移して始めるか、空のプロファイルで始めるかを選ぶ
 * - 既に共有されているフォルダ: 合流する。このPCのローカルのデータとは統合しない
 */
export function SharedFolderConnectDialog({
  inspected,
  knownSharedFolderIds,
  isConnecting,
  onConnect,
  onClose,
}: SharedFolderConnectDialogProps) {
  const inspection = inspected?.inspection ?? null
  const isOpen =
    inspection !== null &&
    (inspection.kind === "empty" || inspection.kind === "shared")
  const isKnown =
    inspection !== null &&
    inspection.kind === "shared" &&
    knownSharedFolderIds.includes(inspection.sharedFolderId)

  return (
    <AlertDialog
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open && !isConnecting) onClose()
      }}
    >
      <AlertDialogHeader>
        <ConfirmationTitleRow variant="default">
          <AlertDialogTitle>
            {inspection?.kind === "empty"
              ? "この共有フォルダには、共有しているデータがありません"
              : "この共有フォルダは、既に共有されています"}
          </AlertDialogTitle>
        </ConfirmationTitleRow>
        <AlertDialogDescription className="break-all whitespace-pre-line">
          {inspected?.sharedFolderPath}
          {"\n\n"}
          {inspection?.kind === "empty"
            ? "このPCのローカルモードのデータ（データベースと画像）を写して共有を始めるか、空の共有プロファイルとして始めるかを選んでください。ローカルモードのデータはそのまま残ります。"
            : isKnown
              ? "このPCで登録済みの共有フォルダです。このパスで使うように登録し直します。"
              : "共有フォルダのデータから、このPCの共有モードのデータベースを作ります。このPCのローカルモードのデータとは混ぜません（ローカルモードのデータはそのまま残ります）。まとめたい場合は、アーカイブの書き出しと取り込みを使ってください。"}
          {"\n\n"}
          設定は、再起動したあとに反映されます。
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel isDisabled={isConnecting}>
          キャンセル
        </AlertDialogCancel>
        {inspection?.kind === "empty" ? (
          <>
            <Button
              variant="outline"
              isDisabled={isConnecting}
              onPress={() => onConnect("create-empty")}
            >
              空のプロファイルで始める
            </Button>
            <Button
              isDisabled={isConnecting}
              onPress={() => onConnect("migrate-local")}
            >
              {isConnecting && <Spinner className="mr-2" />}
              ローカルのデータを移して始める
            </Button>
          </>
        ) : (
          <Button isDisabled={isConnecting} onPress={() => onConnect("join")}>
            {isConnecting && <Spinner className="mr-2" />}
            {isKnown ? "登録し直す" : "合流する"}
          </Button>
        )}
      </AlertDialogFooter>
    </AlertDialog>
  )
}
