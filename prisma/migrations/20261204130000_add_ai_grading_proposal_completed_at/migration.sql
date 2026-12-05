-- AI採点の確認を、最後の「AI提案を画面で見る」で完了させる（docs/vlm-grading-design.md §3-4）。
--
--   AiGradingQuestion.proposalCompletedAt   先生が確認を終えて AI提案を完了した日時（確認の答えを変えると空に戻る）
--
-- nullable な列を足し、既に確認に全部答えてある設問は完了済みとして埋める（今までは答え終えた時点で
-- AI提案を画面で見ていたので、確認の完了待ちに戻さない。時刻はその設問の行の updatedAt を写す）。
-- 既存の行の id・時刻・他の列の値には触らない（docs/unified-archive-design.md §8 の規約1）。

-- AlterTable
ALTER TABLE "AiGradingQuestion" ADD COLUMN "proposalCompletedAt" DATETIME;

-- 確認に全部答えてある、判断済みの設問を完了済みにする
UPDATE "AiGradingQuestion"
SET "proposalCompletedAt" = "updatedAt"
WHERE "status" = 'judged'
  AND NOT EXISTS (
    SELECT 1 FROM "AiGradingConfirmation"
    WHERE "AiGradingConfirmation"."questionId" = "AiGradingQuestion"."id"
      AND "AiGradingConfirmation"."answeredAt" IS NULL
  );
