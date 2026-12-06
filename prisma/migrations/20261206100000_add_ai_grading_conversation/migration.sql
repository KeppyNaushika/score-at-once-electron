-- AI採点を、先生と AI が会話しながら採点基準をすり合わせる形にする（docs/vlm-grading-design.md §3-4b）。
--
--   AiGradingMessage                       先生が入力欄に書いた発言（設問を名指さなければ回の全設問）
--   AiGradingConfirmation.blocking         先に詰める論点か（掛かる答案は答えるまで判定しない）
--   AiGradingConfirmation.delegatedAt      先生が「AI に任せる」を選んだ日時
--   AiGradingConfirmation.insistedAt       先生が「この論点はこだわる」を選んだ日時
--   AiGradingJudgment.provisional          仮の判定か（後から直せる論点をおすすめで仮に決めた）
--   AiGradingRequest.replyText             AI から先生への説明
--
-- 表を足し、既定値つきの列と nullable な列を足すだけ（ALTER TABLE … ADD COLUMN で足せる）。
-- 既存の行の id・時刻・値には触らない（docs/unified-archive-design.md §8 の規約1）。

-- CreateTable
CREATE TABLE "AiGradingMessage" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sessionId" TEXT NOT NULL,
    "questionId" TEXT,
    "text" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AiGradingMessage_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AiGradingSession" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AiGradingMessage_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "AiGradingQuestion" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "AiGradingMessage_sessionId_idx" ON "AiGradingMessage"("sessionId");

-- CreateIndex
CREATE INDEX "AiGradingMessage_questionId_idx" ON "AiGradingMessage"("questionId");

-- AlterTable
ALTER TABLE "AiGradingConfirmation" ADD COLUMN "blocking" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "AiGradingConfirmation" ADD COLUMN "delegatedAt" DATETIME;

-- AlterTable
ALTER TABLE "AiGradingConfirmation" ADD COLUMN "insistedAt" DATETIME;

-- AlterTable
ALTER TABLE "AiGradingJudgment" ADD COLUMN "provisional" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "AiGradingRequest" ADD COLUMN "replyText" TEXT NOT NULL DEFAULT '';
