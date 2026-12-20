"use client"

import { ArrowLeftRight, ArrowRight, TriangleAlert } from "lucide-react"
import { useCallback, useId, useMemo, useState } from "react"

import type { PendingChange } from "@/components/exams/06-student-answers/types"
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
import { Switch } from "@/components/ui/switch"
import type { PlacementScorePolicy } from "@/electron-src/lib/prisma/studentAnswer/placementApply"

interface ConfirmChangesModalProps {
  isOpen: boolean
  onClose: () => void
  pendingChanges: PendingChange[]
  onConfirm: (policies: Record<string, PlacementScorePolicy>) => Promise<void>
  onReset?: () => Promise<void>
}

/** ページが変わる移動か（＝採点は追従不可・破棄一択）。同定は examPageId で行う */
function isPageChange(change: PendingChange): boolean {
  return change.fromPosition.examPageId !== change.toPosition.examPageId
}

/**
 * 変更適用の確認モーダル（ハイブリッド方式）。
 * - 追従(carry)のみの①は摩擦なく流す。
 * - 破棄を伴う項目（②③のページ変化・①の破棄選択）は行ごとにチェック必須＋最終確認1回。
 */
export function ConfirmChangesModal({
  isOpen,
  onClose,
  pendingChanges,
  onConfirm,
  onReset,
}: ConfirmChangesModalProps) {
  // 同一ページ変更の方針（既定 carry）。ページ変化は常に discard で state に持たない。
  const [samePagePolicies, setSamePagePolicies] = useState<
    Record<string, PlacementScorePolicy>
  >({})
  const [ackedDiscards, setAckedDiscards] = useState<Set<string>>(new Set())
  const [phase, setPhase] = useState<"list" | "confirm">("list")
  const [isApplying, setIsApplying] = useState(false)
  // Checkbox・Switch はそれ自体が <label> なので外側を <label> で包まず、文字は htmlFor で結ぶ
  const controlIdPrefix = useId()

  const effectivePolicy = useCallback(
    (change: PendingChange): PlacementScorePolicy =>
      isPageChange(change)
        ? "discard"
        : (samePagePolicies[change.id] ?? "carry"),
    [samePagePolicies]
  )

  const discardChanges = useMemo(
    () =>
      pendingChanges.filter((change) => effectivePolicy(change) === "discard"),
    [pendingChanges, effectivePolicy]
  )
  const carryCount = pendingChanges.length - discardChanges.length
  const unackedCount = discardChanges.filter(
    (change) => !ackedDiscards.has(change.id)
  ).length
  const allAcked = unackedCount === 0

  const buildPolicies = (): Record<string, PlacementScorePolicy> => {
    const policies: Record<string, PlacementScorePolicy> = {}
    for (const change of pendingChanges) {
      policies[change.id] = effectivePolicy(change)
    }
    return policies
  }

  const resetLocalState = () => {
    setSamePagePolicies({})
    setAckedDiscards(new Set())
    setPhase("list")
  }

  const handleClose = () => {
    resetLocalState()
    onClose()
  }

  const handleProceed = () => {
    // 破棄があれば2段階目の最終確認へ。追従のみなら直接適用。
    if (discardChanges.length > 0) {
      setPhase("confirm")
    } else {
      void applyNow()
    }
  }

  const applyNow = async () => {
    setIsApplying(true)
    try {
      await onConfirm(buildPolicies())
      resetLocalState()
      onClose()
    } catch (error) {
      console.error("変更の適用に失敗しました:", error)
    } finally {
      setIsApplying(false)
    }
  }

  const setPolicy = (changeId: string, policy: PlacementScorePolicy) => {
    setSamePagePolicies((prev) => ({ ...prev, [changeId]: policy }))
    // discard→carry に戻したら ack もクリア
    if (policy === "carry") {
      setAckedDiscards((prev) => {
        const next = new Set(prev)
        next.delete(changeId)
        return next
      })
    }
  }

  const toggleAck = (changeId: string) => {
    setAckedDiscards((prev) => {
      const next = new Set(prev)
      if (next.has(changeId)) next.delete(changeId)
      else next.add(changeId)
      return next
    })
  }

  return (
    <Dialog
      isOpen={isOpen}
      onOpenChange={handleClose}
      className="max-h-[85vh] max-w-3xl overflow-hidden"
    >
      {/* Dialog の中身の箱は外側の display を引き継ぐだけで縦並びにも高さにも
          ならないので、縦の flex と高さの上限（外側の max-h から上下の余白 p-6 を
          引いた分）はこの包みが持つ。リストだけをスクロールさせ、フッタを常時見せる */}
      <div className="flex max-h-[calc(85vh-3rem)] min-h-0 flex-col gap-6">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {pendingChanges.length}件の配置変更を反映
          </DialogTitle>
          <DialogDescription>
            追従 {carryCount}件 / 破棄 {discardChanges.length}件
            {discardChanges.length > 0 &&
              "（破棄は対象生徒の再採点が必要です）"}
          </DialogDescription>
        </DialogHeader>

        {/* 変更リスト（固定高スクロール。フッタは常時可視） */}
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
          {pendingChanges.map((change, index) => {
            const pageChange = isPageChange(change)
            const policy = effectivePolicy(change)
            const isSwap = change.targetFileId !== null
            const needsAck = policy === "discard"
            const acked = ackedDiscards.has(change.id)
            const carrySwitchId = `${controlIdPrefix}-carry-${change.id}`
            const ackCheckboxId = `${controlIdPrefix}-ack-${change.id}`
            const carryLabelId = `${controlIdPrefix}-carry-label-${change.id}`
            const ackLabelId = `${controlIdPrefix}-ack-label-${change.id}`

            return (
              <div
                key={change.id}
                className={`rounded-lg border p-3 ${
                  policy === "discard"
                    ? "border-red-200 bg-red-50"
                    : "border-blue-200 bg-blue-50"
                }`}
              >
                <div className="flex items-center gap-3">
                  <span className="min-w-6 font-mono text-xs text-gray-500">
                    #{index + 1}
                  </span>
                  <div className="flex flex-1 items-center gap-2 text-sm">
                    <span className="font-medium">
                      {change.fromPosition.studentName || "未配置"}
                      <span className="ml-1 text-gray-500">
                        P{change.fromPosition.pageNumber}
                      </span>
                    </span>
                    {isSwap ? (
                      <ArrowLeftRight className="h-4 w-4 text-gray-400" />
                    ) : (
                      <ArrowRight className="h-4 w-4 text-gray-400" />
                    )}
                    <span className="font-medium">
                      {change.toPosition.studentName || "未配置"}
                      <span className="ml-1 text-gray-500">
                        P{change.toPosition.pageNumber}
                      </span>
                    </span>
                    {isSwap && (
                      <span className="rounded bg-white px-1.5 py-0.5 text-xs text-gray-600">
                        入れ替え
                      </span>
                    )}
                  </div>

                  {/* 同一ページのみ carry/discard を選べる */}
                  {!pageChange ? (
                    <div className="flex shrink-0 items-center gap-2 text-xs text-gray-700">
                      <Label
                        id={carryLabelId}
                        htmlFor={carrySwitchId}
                        className="cursor-pointer text-xs font-normal"
                      >
                        採点を移す
                      </Label>
                      <Switch
                        id={carrySwitchId}
                        aria-labelledby={carryLabelId}
                        isSelected={policy === "carry"}
                        onChange={(isSelected) =>
                          setPolicy(change.id, isSelected ? "carry" : "discard")
                        }
                      />
                    </div>
                  ) : (
                    <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-red-600">
                      <TriangleAlert className="h-3.5 w-3.5" />
                      ページ変更→破棄
                    </span>
                  )}
                </div>

                {/* 破棄項目は了解チェック必須 */}
                {needsAck && (
                  <div className="mt-2 flex items-center gap-2 text-xs font-medium text-red-700">
                    <Checkbox
                      id={ackCheckboxId}
                      aria-labelledby={ackLabelId}
                      isSelected={acked}
                      onChange={() => toggleAck(change.id)}
                    />
                    <Label
                      id={ackLabelId}
                      htmlFor={ackCheckboxId}
                      className="cursor-pointer gap-0 text-xs leading-normal"
                    >
                      {change.toPosition.studentName || "対象生徒"}
                      の採点を破棄することを了解
                    </Label>
                  </div>
                )}
              </div>
            )
          })}
        </div>

        <DialogFooter className="flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-xs">
            {phase === "confirm" ? (
              <span className="font-medium text-red-700">
                破棄を伴います。よろしいですか？（{discardChanges.length}
                件を破棄）
              </span>
            ) : (
              !allAcked && (
                <span className="text-red-600">
                  未了解 {unackedCount}件（破棄項目を全てチェックしてください）
                </span>
              )
            )}
          </div>
          <div className="flex gap-2">
            {phase === "confirm" ? (
              <>
                <Button
                  variant="outline"
                  onPress={() => setPhase("list")}
                  isDisabled={isApplying}
                >
                  戻る
                </Button>
                <Button
                  onPress={applyNow}
                  isDisabled={isApplying}
                  className="bg-red-600 hover:bg-red-700"
                >
                  {isApplying && <Spinner className="mr-2" />}
                  破棄して反映
                </Button>
              </>
            ) : (
              <>
                <Button
                  variant="outline"
                  onPress={handleClose}
                  isDisabled={isApplying}
                >
                  キャンセル
                </Button>
                {onReset && (
                  <Button
                    variant="outline"
                    onPress={onReset}
                    isDisabled={isApplying}
                    className="border-red-300 text-red-600 hover:bg-red-50"
                  >
                    リセット
                  </Button>
                )}
                <Button
                  onPress={handleProceed}
                  isDisabled={isApplying || !allAcked}
                >
                  {isApplying && <Spinner className="mr-2" />}
                  反映
                </Button>
              </>
            )}
          </div>
        </DialogFooter>
      </div>
    </Dialog>
  )
}
