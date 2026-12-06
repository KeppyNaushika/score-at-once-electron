-- AI に何を送ったかをチャットで正確に伝えるため、依頼ごとに送った答案の一覧画像の枚数を残す
-- （docs/vlm-grading-design.md §3-4b）。
--
--   AiGradingRequest.sheetCount   送った答案の一覧画像の枚数
--
-- 既定値つきの列を足すだけ。既存の行は 0（枚数は記録していなかった）。
-- 既存の行の id・時刻・値には触らない（docs/unified-archive-design.md §8 の規約1）。

-- AlterTable
ALTER TABLE "AiGradingRequest" ADD COLUMN "sheetCount" INTEGER NOT NULL DEFAULT 0;
