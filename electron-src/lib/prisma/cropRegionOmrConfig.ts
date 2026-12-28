/**
 * CropRegionOmrConfig CRUD操作
 */

import type { Prisma } from "@prisma/client"

import type { CropRegionOmrConfigWithOptions } from "@/types/omr.types"

import { recordAuditLog } from "./auditLog"
import {
  resolveCropRegionTargets,
  resolveExamScopeByCropRegion,
} from "./auditScope"
import prisma from "./client"

/** マーク欄の1行の選択肢（バブルの位置はページ全体の 0-1 座標） */
interface OmrChoiceOptionInput {
  choiceIndex: number
  label: string
  isCorrect: boolean
  shape?: string | null
  normalizedCx?: number | null
  normalizedCy?: number | null
  normalizedWidth?: number | null
  normalizedHeight?: number | null
}

/**
 * マーク欄の1行の書き込み。並びの順がそのまま行の順（`order`）になる。
 *
 * - `id`: 既にある行の id。新しい行では省く
 * - `label`: 行の名前（「ア」「イ」など。1行だけの枠では null でよい）
 * - `colorThreshold` / `areaThreshold`: 省くと既にある行の値を保つ（新しい行では null）
 */
export type OmrRowInput = Pick<
  Prisma.CropRegionOmrConfigUncheckedCreateInput,
  | "id"
  | "label"
  | "numChoices"
  | "choiceLayout"
  | "colorThreshold"
  | "areaThreshold"
> & {
  type: "choice"
  choiceOptions: OmrChoiceOptionInput[]
}

/** 採点枠1つのマーク欄の書き込み（行の全部と順不同） */
export interface SaveOmrRowsData {
  cropRegionId: string
  /** 行の答えの順序を問わないか（完答の枠。行が1つなら効かない） */
  omrRowsUnordered: boolean
  rows: OmrRowInput[]
}

const rowAttributes = (row: OmrRowInput, order: number) => ({
  order,
  label: row.label ?? null,
  type: row.type,
  numChoices: row.numChoices ?? null,
  choiceLayout: row.choiceLayout ?? null,
  ...(row.colorThreshold !== undefined && {
    colorThreshold: row.colorThreshold,
  }),
  ...(row.areaThreshold !== undefined && { areaThreshold: row.areaThreshold }),
})

/**
 * 採点枠1つのマーク欄を、渡した行の並びに揃える。
 *
 * 行は id ごとの差分で書く: 渡した id の行は書き換え、id の無い行は作り、渡さなかった行は消す。
 * 全部消して作り直すと、同期の削除の記録が行の数だけ残るため。
 * 行の選択肢は、今までどおり行ごとに消して作り直す。
 */
export async function saveOmrRows(
  data: SaveOmrRowsData
): Promise<CropRegionOmrConfigWithOptions[]> {
  const result = await prisma.$transaction(async (tx) => {
    const cropRegion = await tx.cropRegion.findUniqueOrThrow({
      where: { id: data.cropRegionId },
      include: { omrConfigs: true },
    })

    if (cropRegion.omrRowsUnordered !== data.omrRowsUnordered) {
      await tx.cropRegion.update({
        where: { id: cropRegion.id },
        data: { omrRowsUnordered: data.omrRowsUnordered },
      })
    }

    const keptRowIds = new Set(
      data.rows.flatMap((row) => (row.id === undefined ? [] : [row.id]))
    )
    const removedRowIds = cropRegion.omrConfigs
      .filter((omrConfig) => !keptRowIds.has(omrConfig.id))
      .map((omrConfig) => omrConfig.id)
    if (removedRowIds.length > 0) {
      await tx.cropRegionOmrConfig.deleteMany({
        where: { id: { in: removedRowIds } },
      })
    }

    const existingRowIds = new Set(
      cropRegion.omrConfigs.map((omrConfig) => omrConfig.id)
    )
    for (const [order, row] of data.rows.entries()) {
      const savedRow =
        row.id !== undefined && existingRowIds.has(row.id)
          ? await tx.cropRegionOmrConfig.update({
              where: { id: row.id },
              data: rowAttributes(row, order),
            })
          : await tx.cropRegionOmrConfig.create({
              data: {
                cropRegionId: cropRegion.id,
                ...rowAttributes(row, order),
              },
            })

      await tx.cropRegionOmrChoiceOption.deleteMany({
        where: { omrConfigId: savedRow.id },
      })
      if (row.choiceOptions.length > 0) {
        await tx.cropRegionOmrChoiceOption.createMany({
          data: row.choiceOptions.map((choiceOption) => ({
            omrConfigId: savedRow.id,
            choiceIndex: choiceOption.choiceIndex,
            label: choiceOption.label,
            isCorrect: choiceOption.isCorrect,
            shape: choiceOption.shape ?? null,
            normalizedCx: choiceOption.normalizedCx ?? null,
            normalizedCy: choiceOption.normalizedCy ?? null,
            normalizedWidth: choiceOption.normalizedWidth ?? null,
            normalizedHeight: choiceOption.normalizedHeight ?? null,
          })),
        })
      }
    }

    return tx.cropRegionOmrConfig.findMany({
      where: { cropRegionId: cropRegion.id },
      include: {
        choiceOptions: { orderBy: { choiceIndex: "asc" } },
      },
      orderBy: { order: "asc" },
    })
  })

  const scope = await resolveExamScopeByCropRegion(data.cropRegionId)
  await recordAuditLog({
    action: "exam.omr_config.update",
    entityType: "CropRegionOmrConfig",
    entityId: data.cropRegionId,
    scopeId: scope.scopeId,
    scopeLabel: scope.scopeLabel,
    coalesceKey: `omr_config:${data.cropRegionId}`,
    targets: await resolveCropRegionTargets(data.cropRegionId),
  })

  return result
}

/**
 * 採点枠のマーク欄を全部の行ごと削除
 */
export async function deleteOmrConfig(cropRegionId: string): Promise<void> {
  await prisma.cropRegionOmrConfig.deleteMany({
    where: { cropRegionId },
  })

  const scope = await resolveExamScopeByCropRegion(cropRegionId)
  await recordAuditLog({
    action: "exam.omr_config.update",
    entityType: "CropRegionOmrConfig",
    entityId: cropRegionId,
    scopeId: scope.scopeId,
    scopeLabel: scope.scopeLabel,
    summary: "OMR設定を削除しました",
    targets: await resolveCropRegionTargets(cropRegionId),
  })
}

/**
 * 試験IDに紐づく全OMR設定（マーク欄の行）を、枠の順・行の順に取得
 */
export async function getOmrConfigsByExamId(
  examId: string
): Promise<CropRegionOmrConfigWithOptions[]> {
  return prisma.cropRegionOmrConfig.findMany({
    where: {
      cropRegion: {
        examPage: { examId },
      },
    },
    include: {
      choiceOptions: { orderBy: { choiceIndex: "asc" } },
    },
    orderBy: [{ cropRegion: { orderIndex: "asc" } }, { order: "asc" }],
  })
}
