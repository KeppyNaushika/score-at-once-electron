-- AI採点が、採点方式の変更（類型方式・加点方式・減点方式へ）を提案できるようにする（docs/vlm-grading-design.md）。
--
--   AiGradingSession.allowMethodSuggestion       採点方式の変更を提案してよいか（始めたときの設定の写し）
--   AiGradingQuestion.suggestedScoringMethod     AI が提案した採点方式（提案が無ければ ""）
--   AiGradingQuestion.suggestionReason           提案の理由
--   AiGradingQuestion.suggestionDismissedAt      先生が提案を閉じた日時
--
-- 既定値つきの列と nullable な列を足すだけ（ALTER TABLE … ADD COLUMN で足せる）。
-- 既存の行の id・時刻・値には触らない（docs/unified-archive-design.md §8 の規約1）。

-- AlterTable
ALTER TABLE "AiGradingSession" ADD COLUMN "allowMethodSuggestion" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "AiGradingQuestion" ADD COLUMN "suggestedScoringMethod" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "AiGradingQuestion" ADD COLUMN "suggestionReason" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "AiGradingQuestion" ADD COLUMN "suggestionDismissedAt" DATETIME;
