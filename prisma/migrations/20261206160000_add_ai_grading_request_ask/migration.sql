-- AI に何を頼んだかをチャットで正確に伝え、返るはずの判定の数を決めるため、依頼ごとに頼んだことを残す
-- （docs/vlm-grading-design.md §3-4b）。
--
--   AiGradingRequest.ask   first = 判定できる答案の判定と確認、changes = 変わる判定だけ、all = 全答案の判定を確定
--
-- 既定値つきの列を足し、会話の次の回（kind = turn）の既存の行は changes にする
-- （「残りは任せる」の回は記録していなかったので区別できない。changes として読む）。
-- 既存の行の id・時刻には触らない（docs/unified-archive-design.md §8 の規約1）。

-- AlterTable
ALTER TABLE "AiGradingRequest" ADD COLUMN "ask" TEXT NOT NULL DEFAULT 'first';

UPDATE "AiGradingRequest" SET "ask" = 'changes' WHERE "kind" = 'turn';
