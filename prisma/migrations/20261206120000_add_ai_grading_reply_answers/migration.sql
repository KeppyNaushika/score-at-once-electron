-- AI の返事で触れた答案を、チャットに切り出しで見せる（docs/vlm-grading-design.md §3-4b）。
--
--   AiGradingReplyAnswer   AI の返事（AiGradingRequest.replyText）で見せる答案
--
-- 表を足すだけ。既存の行には触らない（docs/unified-archive-design.md §8 の規約1）。

-- CreateTable
CREATE TABLE "AiGradingReplyAnswer" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "requestId" TEXT NOT NULL,
    "examStudentId" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AiGradingReplyAnswer_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "AiGradingRequest" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AiGradingReplyAnswer_examStudentId_fkey" FOREIGN KEY ("examStudentId") REFERENCES "ExamStudent" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "AiGradingReplyAnswer_requestId_idx" ON "AiGradingReplyAnswer"("requestId");

-- CreateIndex
CREATE INDEX "AiGradingReplyAnswer_examStudentId_idx" ON "AiGradingReplyAnswer"("examStudentId");
