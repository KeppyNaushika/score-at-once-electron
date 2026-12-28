/**
 * CropRegionOmrConfig IPC ハンドラー
 */

import {
  deleteOmrConfig,
  getOmrConfigsByExamId,
  saveOmrRows,
  type SaveOmrRowsData,
} from "../lib/prisma/cropRegionOmrConfig"
import { type HandlerMap } from "./ipcHandlerUtils"

/** OMR設定（CropRegionOmrConfig）のCRUD用IPCチャンネルを登録する */
export const omrConfigHandlers = {
  "omr-config:save-rows": (data: SaveOmrRowsData) => saveOmrRows(data),

  "omr-config:delete": async (cropRegionId: string) => {
    await deleteOmrConfig(cropRegionId)
  },

  "omr-config:get-by-exam": (examId: string) => getOmrConfigsByExamId(examId),
} satisfies HandlerMap
