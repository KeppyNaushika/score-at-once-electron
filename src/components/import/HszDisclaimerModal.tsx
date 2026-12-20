"use client"

import { FileArchive, TriangleAlert } from "lucide-react"
import { useId, useState } from "react"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Spinner } from "@/components/ui/spinner"
import type { UseImportWizardReturn } from "@/hooks/import/useImportWizard"

/**
 * 外部フォーマット別の表示情報
 */
const FORMAT_INFO = {
  hsz: {
    productName: "百問繚乱",
    companyName: "株式会社シンプルエデュケーション",
  },
  dat: {
    productName: "リアテンダント",
    companyName: "大日本印刷株式会社",
  },
} as const

interface HszDisclaimerBodyProps {
  fileName: string
  productName: string
  companyName: string
  isProcessing: boolean
  onAccept: () => void
  onDismiss: () => void
}

/**
 * 免責事項ダイアログの中身
 *
 * 閉じている間は呼び出し側でマウントしないため、開くたびに同意チェックが
 * 外れた状態から始まる。
 */
function HszDisclaimerBody({
  fileName,
  productName,
  companyName,
  isProcessing,
  onAccept,
  onDismiss,
}: HszDisclaimerBodyProps) {
  const [agreed, setAgreed] = useState(false)
  // Checkbox はそれ自体が <label> なので外側を <label> で包まず、文字は htmlFor で結ぶ
  const agreeCheckboxId = useId()
  const agreeLabelId = useId()

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <TriangleAlert className="h-5 w-5 text-amber-500" />
          他社フォーマットの変換
        </DialogTitle>
        <DialogDescription>
          {productName}
          のデータファイルを一括採点形式に変換します
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-4 py-2">
        {/* ファイル名表示 */}
        <div className="flex items-center gap-3 rounded-lg bg-muted p-3">
          <FileArchive className="h-5 w-5 shrink-0 text-muted-foreground" />
          <span className="text-sm font-medium break-all">{fileName}</span>
        </div>

        {/* 変換に関する注意事項 */}
        <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/20">
          <p className="text-sm font-medium">変換に関する注意事項</p>
          <ul className="list-inside list-disc space-y-1 text-sm text-muted-foreground">
            <li>
              採点領域の座標は自動変換されますが、精度を保証するものではありません
            </li>
            <li>
              変換後、テンプレート編集画面で各領域の位置を確認・調整してください
            </li>
            <li>
              模範解答画像と採点領域のみが取り込まれます（生徒・採点結果は含まれません）
            </li>
          </ul>
        </div>

        {/* 免責事項 */}
        <div className="space-y-3 rounded-lg border p-4">
          <p className="text-sm font-medium">免責事項</p>
          <div className="space-y-2 text-xs leading-relaxed text-muted-foreground">
            <p>
              本ソフトウェアは、{companyName}
              とは一切の関係がなく、同社からの承認・推奨・技術提供を受けたものではありません。
            </p>
            <p>
              本ソフトウェアに含まれるファイル取り込み機能は、公開されているデータ形式をもとに独自に実装した変換機能であり、同社のソフトウェアの技術・ソースコード・ライセンスに依拠するものではありません。
            </p>
            <ul className="list-inside list-disc space-y-1.5 pl-1">
              <li>
                <span className="font-medium">動作の保証について：</span>
                本機能による取り込み結果の正確性・完全性について、いかなる保証も行いません。取り込み後のデータについては、必ずご自身で内容をご確認ください。
              </li>
              <li>
                <span className="font-medium">データ形式の変更について：</span>
                ソフトウェアの更新等によりデータ形式が変更された場合、本機能が正常に動作しなくなる可能性があります。
              </li>
              <li>
                <span className="font-medium">データの利用について：</span>
                取り込むファイルに含まれるコンテンツ（問題文・解答等）の著作権は、その作成者または権利者に帰属します。ファイルの利用にあたっては、各コンテンツの利用条件を遵守してください。
              </li>
              <li>
                <span className="font-medium">免責：</span>
                本機能の使用により生じたいかなる損害についても、本ソフトウェアの開発者は一切の責任を負いません。
              </li>
            </ul>
          </div>

          {/* 商標表示 */}
          <div className="border-t pt-2 text-[11px] leading-relaxed text-muted-foreground">
            <p>
              「百問繚乱」は、株式会社シンプルエデュケーションの登録商標または商標です。
            </p>
            <p>
              「リアテンダント」は、大日本印刷株式会社の登録商標または商標です。
            </p>
            <p>
              その他、本ソフトウェア内で使用されている会社名・製品名等は、各社の登録商標または商標です。
            </p>
          </div>
        </div>

        {/* 同意チェックボックス */}
        <div className="flex items-start gap-3 rounded-lg border p-3 select-none has-checked:border-amber-400 has-checked:bg-amber-50 dark:has-checked:bg-amber-950/20">
          <Checkbox
            id={agreeCheckboxId}
            aria-labelledby={agreeLabelId}
            isSelected={agreed}
            onChange={(checked) => setAgreed(checked === true)}
            isDisabled={isProcessing}
            className="mt-0.5"
          />
          <Label
            id={agreeLabelId}
            htmlFor={agreeCheckboxId}
            className="flex-1 cursor-pointer leading-normal font-normal"
          >
            上記の免責事項を確認し、同意のうえ変換を行います
          </Label>
        </div>
      </div>

      <DialogFooter>
        <Button variant="outline" onPress={onDismiss} isDisabled={isProcessing}>
          キャンセル
        </Button>
        <Button onPress={onAccept} isDisabled={isProcessing || !agreed}>
          {isProcessing ? (
            <>
              <Spinner className="mr-2" />
              変換中...
            </>
          ) : (
            "変換して取り込む"
          )}
        </Button>
      </DialogFooter>
    </>
  )
}

interface HszDisclaimerModalProps {
  wizard: UseImportWizardReturn
}

export function HszDisclaimerModal({ wizard }: HszDisclaimerModalProps) {
  const { state, acceptHszDisclaimer, dismissHszDisclaimer } = wizard

  const fileName = state.hszOriginalPath
    ? (state.hszOriginalPath.split(/[/\\]/).pop() ?? "")
    : ""

  const formatKey = state.sourceFormat === "dat" ? "dat" : "hsz"
  const { productName, companyName } = FORMAT_INFO[formatKey]

  return (
    <Dialog
      isOpen={state.showHszDisclaimer === true}
      className="max-h-[90vh] max-w-lg overflow-y-auto"
      onOpenChange={(open) => {
        if (!open && !state.isProcessing) {
          dismissHszDisclaimer()
        }
      }}
    >
      {state.showHszDisclaimer === true && (
        <HszDisclaimerBody
          fileName={fileName}
          productName={productName}
          companyName={companyName}
          isProcessing={state.isProcessing}
          onAccept={acceptHszDisclaimer}
          onDismiss={dismissHszDisclaimer}
        />
      )}
    </Dialog>
  )
}
