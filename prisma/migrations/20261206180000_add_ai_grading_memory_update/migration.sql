-- AI採点の会話から、先生の採点の基準を AI がメモリ（AiGradingPolicy）に反映する（docs/vlm-grading-design.md §3-4c）。
--
--   AiGradingMemoryUpdate   メモリの見直し1回（自動で反映した・追加するか聞いている・断った など）
--   AiGradingMemoryChange   見直しでの変更1つ（追加・書き換え・削除）
--
-- 表を足すだけ。既存の行には触らない（docs/unified-archive-design.md §8 の規約1）。

-- CreateTable
CREATE TABLE "AiGradingMemoryUpdate" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sessionId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'running',
    "mode" TEXT NOT NULL,
    "trigger" TEXT NOT NULL,
    "sourceText" TEXT NOT NULL,
    "replyText" TEXT NOT NULL DEFAULT '',
    "errorMessage" TEXT NOT NULL DEFAULT '',
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "cacheReadTokens" INTEGER NOT NULL DEFAULT 0,
    "cacheWriteTokens" INTEGER NOT NULL DEFAULT 0,
    "endedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AiGradingMemoryUpdate_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AiGradingSession" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AiGradingMemoryChange" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "updateId" TEXT NOT NULL,
    "policyId" TEXT,
    "beforeText" TEXT NOT NULL DEFAULT '',
    "afterText" TEXT NOT NULL DEFAULT '',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AiGradingMemoryChange_updateId_fkey" FOREIGN KEY ("updateId") REFERENCES "AiGradingMemoryUpdate" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AiGradingMemoryChange_policyId_fkey" FOREIGN KEY ("policyId") REFERENCES "AiGradingPolicy" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "AiGradingMemoryUpdate_sessionId_idx" ON "AiGradingMemoryUpdate"("sessionId");

-- CreateIndex
CREATE INDEX "AiGradingMemoryChange_updateId_idx" ON "AiGradingMemoryChange"("updateId");

-- CreateIndex
CREATE INDEX "AiGradingMemoryChange_policyId_idx" ON "AiGradingMemoryChange"("policyId");
