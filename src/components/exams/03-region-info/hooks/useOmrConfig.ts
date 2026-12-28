"use client"

import { useMutation, useQuery } from "@tanstack/react-query"
import { useCallback, useMemo } from "react"

import {
  deleteOmrConfigMutation,
  omrConfigsQuery,
  saveOmrRowsMutation,
} from "@/queries/omr"
import type { CropRegionOmrConfigWithOptions } from "@/types/omr.types"

/** 未設定の枠に毎回新しい配列を作らないための空値 */
const NO_OMR_ROWS: CropRegionOmrConfigWithOptions[] = []

/**
 * 試験に紐づくOMR設定（マーク欄の行）を扱うフック。
 *
 * 行は採点領域idで引くので、表示のたびに枠ごとへ畳む（DB から返るのは枠の順・行の順の並び）。
 */
export function useOmrConfig(examId: string) {
  const { data: omrConfigRows } = useQuery(omrConfigsQuery(examId))
  const saveOmrRowsMutate = useMutation(saveOmrRowsMutation(examId))
  const deleteOmrConfigMutate = useMutation(deleteOmrConfigMutation(examId))

  const omrRowsByCropRegionId = useMemo(() => {
    const rowsByCropRegionId = new Map<
      string,
      CropRegionOmrConfigWithOptions[]
    >()
    for (const omrConfig of omrConfigRows ?? []) {
      const rows = rowsByCropRegionId.get(omrConfig.cropRegionId) ?? []
      rows.push(omrConfig)
      rowsByCropRegionId.set(omrConfig.cropRegionId, rows)
    }
    return rowsByCropRegionId
  }, [omrConfigRows])

  /** 枠のマーク欄を保存。書けたかどうかを返す（呼び出し側がダイアログを閉じる判断に使う） */
  const saveOmrRows = useCallback(
    async (
      input: Parameters<typeof saveOmrRowsMutate.mutateAsync>[0]
    ): Promise<boolean> => {
      try {
        await saveOmrRowsMutate.mutateAsync(input)
        return true
      } catch {
        // 失敗の知らせは中央のトーストが出す
        return false
      }
    },
    [saveOmrRowsMutate]
  )

  const deleteOmrConfig = useCallback(
    async (cropRegionId: string): Promise<boolean> => {
      try {
        await deleteOmrConfigMutate.mutateAsync(cropRegionId)
        return true
      } catch {
        return false
      }
    },
    [deleteOmrConfigMutate]
  )

  const getOmrRows = useCallback(
    (cropRegionId: string) =>
      omrRowsByCropRegionId.get(cropRegionId) ?? NO_OMR_ROWS,
    [omrRowsByCropRegionId]
  )

  return {
    getOmrRows,
    saveOmrRows,
    deleteOmrConfig,
  }
}
