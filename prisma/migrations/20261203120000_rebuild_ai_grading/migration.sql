-- AI採点を作り直す（docs/vlm-grading-design.md）。答案を1件ずつ送って2段目でまとめ直す形をやめ、
-- 設問1問分の答案を画像のまま一度に送り、先生の確認（選択肢の形）を経て AI提案を作る形にする。
--
-- 旧来の13表は捨てる（AI採点は同意した人だけが使う実験の機能で、記録は移さない。2026-12-03 決定）:
--   AiPrompt・AiPromptQuestionImage・AiGradingRun・AiGradingAttempt・AiAttemptRubricMatch・
--   AiRubricProposal・AiRubricProposalOption・AiRubricProposalMember・AiRubricProposalResponse・
--   AiRubricProposalResponseScore・AiRubricProposalAdviceDraft・AiRubricProposalInstructionDraft・
--   AiAttemptResponse
--   表を落とすと、その表の同期のトリガーも一緒に消える（同期の準備 setupSync が今の表について作り直す）。
--
-- 新しく作る表:
--   AiGradingSession             AI採点の1回（試験×教員）。事業者・モデル・送り方・気をつけてほしいこと・送った採点の方針
--   AiGradingMaterial            回に添付した資料の画像
--   AiGradingPolicy              採点の方針（教員ごと）
--   AiGradingQuestion            回で選んだ設問1つ
--   AiGradingRequest             AI への1回の依頼（設問1問分の判断・判断し直し）
--   AiGradingRequestAnswer       依頼で送った答案と、一覧画像の帯に書いた番号
--   AiGradingJudgment            答案1件への判定（読み取り・配点理由）
--   AiGradingConfirmation        先生への確認1件
--   AiGradingConfirmationOption  確認の選択肢
--   AiGradingConfirmationMember  確認に出した答案
--
-- 既存の表の行には触らない（docs/unified-archive-design.md §8 の規約1）。表を落とすのは旧 AI採点の表だけ。
-- 一意制約は置かない（sqlite-nas-sync の制約）。
-- 外部キーの ON UPDATE は schema.prisma で onUpdate を書いていないので、Prisma の既定の CASCADE。

PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;

DROP TABLE IF EXISTS "AiAttemptResponse";
DROP TABLE IF EXISTS "AiRubricProposalInstructionDraft";
DROP TABLE IF EXISTS "AiRubricProposalAdviceDraft";
DROP TABLE IF EXISTS "AiRubricProposalResponseScore";
DROP TABLE IF EXISTS "AiRubricProposalResponse";
DROP TABLE IF EXISTS "AiRubricProposalMember";
DROP TABLE IF EXISTS "AiRubricProposalOption";
DROP TABLE IF EXISTS "AiRubricProposal";
DROP TABLE IF EXISTS "AiAttemptRubricMatch";
DROP TABLE IF EXISTS "AiGradingAttempt";
DROP TABLE IF EXISTS "AiGradingRun";
DROP TABLE IF EXISTS "AiPromptQuestionImage";
DROP TABLE IF EXISTS "AiPrompt";

PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateTable
CREATE TABLE "AiGradingSession" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "examId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "effort" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "notes" TEXT NOT NULL DEFAULT '',
    "policyText" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AiGradingSession_examId_fkey" FOREIGN KEY ("examId") REFERENCES "Exam" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AiGradingSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AiGradingMaterial" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sessionId" TEXT NOT NULL,
    "imagePath" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AiGradingMaterial_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AiGradingSession" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AiGradingPolicy" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AiGradingPolicy_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AiGradingQuestion" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sessionId" TEXT NOT NULL,
    "cropRegionId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "points" DECIMAL,
    "scoringMethod" TEXT NOT NULL DEFAULT '',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "errorMessage" TEXT NOT NULL DEFAULT '',
    "adoptedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AiGradingQuestion_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "AiGradingSession" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AiGradingQuestion_cropRegionId_fkey" FOREIGN KEY ("cropRegionId") REFERENCES "CropRegion" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AiGradingRequest" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "questionId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "externalBatchId" TEXT,
    "submittedClientId" TEXT NOT NULL,
    "inputTokens" INTEGER NOT NULL DEFAULT 0,
    "outputTokens" INTEGER NOT NULL DEFAULT 0,
    "cacheReadTokens" INTEGER NOT NULL DEFAULT 0,
    "cacheWriteTokens" INTEGER NOT NULL DEFAULT 0,
    "errorMessage" TEXT NOT NULL DEFAULT '',
    "endedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AiGradingRequest_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "AiGradingQuestion" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AiGradingRequestAnswer" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "requestId" TEXT NOT NULL,
    "examStudentId" TEXT NOT NULL,
    "answerNumber" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AiGradingRequestAnswer_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "AiGradingRequest" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AiGradingRequestAnswer_examStudentId_fkey" FOREIGN KEY ("examStudentId") REFERENCES "ExamStudent" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AiGradingJudgment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "questionId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "examStudentId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "partialScore" DECIMAL,
    "scaleLevelId" TEXT,
    "reading" TEXT NOT NULL DEFAULT '',
    "reason" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AiGradingJudgment_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "AiGradingQuestion" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AiGradingJudgment_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "AiGradingRequest" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AiGradingJudgment_examStudentId_fkey" FOREIGN KEY ("examStudentId") REFERENCES "ExamStudent" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AiGradingJudgment_scaleLevelId_fkey" FOREIGN KEY ("scaleLevelId") REFERENCES "ScoreScaleLevel" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AiGradingConfirmation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "questionId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "questionText" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "otherText" TEXT NOT NULL DEFAULT '',
    "answeredAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AiGradingConfirmation_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "AiGradingQuestion" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AiGradingConfirmation_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "AiGradingRequest" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AiGradingConfirmationOption" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "confirmationId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "recommended" BOOLEAN NOT NULL DEFAULT false,
    "chosen" BOOLEAN NOT NULL DEFAULT false,
    "setStatus" TEXT NOT NULL,
    "setScore" DECIMAL,
    "setScaleLevelId" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AiGradingConfirmationOption_confirmationId_fkey" FOREIGN KEY ("confirmationId") REFERENCES "AiGradingConfirmation" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AiGradingConfirmationOption_setScaleLevelId_fkey" FOREIGN KEY ("setScaleLevelId") REFERENCES "ScoreScaleLevel" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AiGradingConfirmationMember" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "confirmationId" TEXT NOT NULL,
    "examStudentId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AiGradingConfirmationMember_confirmationId_fkey" FOREIGN KEY ("confirmationId") REFERENCES "AiGradingConfirmation" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AiGradingConfirmationMember_examStudentId_fkey" FOREIGN KEY ("examStudentId") REFERENCES "ExamStudent" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "AiGradingSession_examId_idx" ON "AiGradingSession"("examId");
CREATE INDEX "AiGradingSession_userId_idx" ON "AiGradingSession"("userId");
CREATE INDEX "AiGradingMaterial_sessionId_idx" ON "AiGradingMaterial"("sessionId");
CREATE INDEX "AiGradingPolicy_userId_idx" ON "AiGradingPolicy"("userId");
CREATE INDEX "AiGradingQuestion_sessionId_idx" ON "AiGradingQuestion"("sessionId");
CREATE INDEX "AiGradingQuestion_cropRegionId_idx" ON "AiGradingQuestion"("cropRegionId");
CREATE INDEX "AiGradingRequest_questionId_idx" ON "AiGradingRequest"("questionId");
CREATE INDEX "AiGradingRequestAnswer_requestId_idx" ON "AiGradingRequestAnswer"("requestId");
CREATE INDEX "AiGradingRequestAnswer_examStudentId_idx" ON "AiGradingRequestAnswer"("examStudentId");
CREATE INDEX "AiGradingJudgment_questionId_idx" ON "AiGradingJudgment"("questionId");
CREATE INDEX "AiGradingJudgment_requestId_idx" ON "AiGradingJudgment"("requestId");
CREATE INDEX "AiGradingJudgment_examStudentId_idx" ON "AiGradingJudgment"("examStudentId");
CREATE INDEX "AiGradingJudgment_scaleLevelId_idx" ON "AiGradingJudgment"("scaleLevelId");
CREATE INDEX "AiGradingConfirmation_questionId_idx" ON "AiGradingConfirmation"("questionId");
CREATE INDEX "AiGradingConfirmation_requestId_idx" ON "AiGradingConfirmation"("requestId");
CREATE INDEX "AiGradingConfirmationOption_confirmationId_idx" ON "AiGradingConfirmationOption"("confirmationId");
CREATE INDEX "AiGradingConfirmationOption_setScaleLevelId_idx" ON "AiGradingConfirmationOption"("setScaleLevelId");
CREATE INDEX "AiGradingConfirmationMember_confirmationId_idx" ON "AiGradingConfirmationMember"("confirmationId");
CREATE INDEX "AiGradingConfirmationMember_examStudentId_idx" ON "AiGradingConfirmationMember"("examStudentId");
