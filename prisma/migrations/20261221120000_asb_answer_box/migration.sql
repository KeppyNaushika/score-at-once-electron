-- 小問・枝問に「欄の中の答えの枠」の列を足す。
--
--   answerBoxCorner     枠を置く欄の角（"bottom-right" / "bottom-left" / "top-right" / "top-left"）。null は枠なし
--   answerBoxWidthMm    枠の幅（mm）
--   answerBoxHeightMm   枠の高さ（mm）
--
-- どれも null を許す列を足すだけ。既存の行は枠なしのままで、解答用紙の見た目は変わらない。
-- 表は作り直さない（RedefineTables は列を取りこぼした事故がある）。
--
-- docs/unified-archive-design.md §8 への適合:
--   1. 既存の行の id と時刻を変えない（UPDATE しない）
--   2〜4. 他の行を参照せず、行を作らず、消さない
ALTER TABLE "AsbSubQuestion" ADD COLUMN "answerBoxCorner" TEXT;
ALTER TABLE "AsbSubQuestion" ADD COLUMN "answerBoxWidthMm" REAL;
ALTER TABLE "AsbSubQuestion" ADD COLUMN "answerBoxHeightMm" REAL;
ALTER TABLE "AsbBranchQuestion" ADD COLUMN "answerBoxCorner" TEXT;
ALTER TABLE "AsbBranchQuestion" ADD COLUMN "answerBoxWidthMm" REAL;
ALTER TABLE "AsbBranchQuestion" ADD COLUMN "answerBoxHeightMm" REAL;
