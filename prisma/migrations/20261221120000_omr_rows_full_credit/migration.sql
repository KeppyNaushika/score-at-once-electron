-- 完答のマーク欄（plans/compound-answer-design.md）。
--
-- 1. マーク欄の設定（CropRegionOmrConfig）を、採点枠1つに複数（＝マーク欄の行）持てるようにする。
--    枠に1つの一意制約を外し、行の順（"order"）と行の名前（"label"）を足す。既存の行は
--    「行が1つの枠」としてそのまま使う
-- 2. 採点枠に、行の答えの順序を問わないか（順不同。"omrRowsUnordered"）を足す
-- 3. 解答用紙作成の定義に、枝問の番号の振り方（"branchLabelScope"）を足す。既存の定義は
--    今の振り方（小問ごと）のまま
-- 4. 画面から作る手段が一度も無かった複合解答の3表（CompoundAnswer / CompoundAnswerMember /
--    CompoundAnswerScore）を消す。取り込みで入った行があっても捨てる
--
-- 表を作り直さない（RedefineTables は列を取りこぼした事故がある）。
--
-- docs/unified-archive-design.md §8 への適合:
--   1. 既存の行の id と時刻を変えない — 列を足すだけで、既存の行を UPDATE しない
--   2〜4. 他の行を参照せず、行を作らない。消すのは表ごと捨てる複合解答の3表だけ
DROP INDEX "CropRegionOmrConfig_cropRegionId_key";
ALTER TABLE "CropRegionOmrConfig" ADD COLUMN "order" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "CropRegionOmrConfig" ADD COLUMN "label" TEXT;
ALTER TABLE "CropRegion" ADD COLUMN "omrRowsUnordered" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "AsbDefinition" ADD COLUMN "branchLabelScope" TEXT NOT NULL DEFAULT 'subQuestion';
DROP TABLE "CompoundAnswerScore";
DROP TABLE "CompoundAnswerMember";
DROP TABLE "CompoundAnswer";
