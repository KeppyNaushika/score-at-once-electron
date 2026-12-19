import type { UnifiedArchiveExportProgress } from "../lib/export/unified-archive/unifiedArchiveCreator"
import { bind } from "./invoke"
import { subscribe } from "./subscribe"

/** 統合アーカイブ（.sao）の書き出し・取り込みの IPC API */
export function createUnifiedArchiveApi() {
  return {
    unifiedArchive: {
      previewExport: bind("unifiedArchive:previewExport"),
      selectExportPath: bind("unifiedArchive:selectExportPath"),
      export: bind("unifiedArchive:export"),
      selectAnyImportFile: bind("unifiedArchive:selectAnyImportFile"),
      selectImportFile: bind("unifiedArchive:selectImportFile"),
      open: bind("unifiedArchive:open"),
      analyze: bind("unifiedArchive:analyze"),
      import: bind("unifiedArchive:import"),
      close: bind("unifiedArchive:close"),

      /** 書き出しが進んだら呼ばれる購読を張る（段と、詰める段ではファイルの数・大きさ） */
      onExportProgress: (
        callback: (progress: UnifiedArchiveExportProgress) => void
      ) => subscribe("unifiedArchive:export-progress", callback),
    },
  }
}
