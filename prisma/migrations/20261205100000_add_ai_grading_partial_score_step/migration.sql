-- AI採点が付ける部分点の刻みを、設問ごとに先生が決める（docs/vlm-grading-design.md §3-1）。
--
--   AiGradingQuestion.partialScoreStep   AI が付ける部分点の刻み（点。1・0.5・0.1・0.01）
--
-- 既定値つきの列を足すだけ（ALTER TABLE … ADD COLUMN で足せる）。既存の設問は、これまでの
-- 判定の点を変えないよう、これまでの刻み 0.01 で埋める。
-- 既存の行の id・時刻・他の列の値には触らない（docs/unified-archive-design.md §8 の規約1）。

-- AlterTable
ALTER TABLE "AiGradingQuestion" ADD COLUMN "partialScoreStep" DECIMAL NOT NULL DEFAULT 1;

-- これまでの設問は 0.01 点刻みで判定させていた
UPDATE "AiGradingQuestion" SET "partialScoreStep" = 0.01;
