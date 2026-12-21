-- 解答用紙の大問番号の表示（AsbDefinition.numberDisplayMode）を、組み合わせて使う2つの列に分ける。
--
--   majorNumberVerticalAlign   縦の揃え（"top" 上揃え / "middle" 中央揃え / "bottom" 下揃え）
--   majorNumberPlacement       置き場所（"inside" 枠の中 / "outside" 枠の外）
--
-- 旧値の読み替えは、見た目が1本も変わらないように決める。
--   "multirow"（結合）  → 中央揃え・枠の中（列の既定のまま）
--   "boxed-top"（四角） → 上揃え・枠の中
-- 想定外の値も、アプリの読み出しと同じく中央揃え・枠の中にする。
--
-- あわせて大問番号の文字の太さ（"fontMajorNumberWeight"、"normal" 標準 / "bold" 太字）を
-- 足す。既存の行は標準（列の既定）で、見た目は変わらない。
--
-- 表を作り直さない（RedefineTables は列を取りこぼした事故がある）。列を足して値を写し、
-- 旧列を落とす。
--
-- docs/unified-archive-design.md §8 への適合:
--   1. 既存の行の id と時刻を変えない — UPDATE は "majorNumberVerticalAlign" だけを書き、
--      "updatedAt" には触れない
--   2〜4. 他の行を参照せず、行を作らず、消さない（同じ行の旧列から写すだけ）
ALTER TABLE "AsbDefinition" ADD COLUMN "majorNumberVerticalAlign" TEXT NOT NULL DEFAULT 'middle';
ALTER TABLE "AsbDefinition" ADD COLUMN "majorNumberPlacement" TEXT NOT NULL DEFAULT 'inside';
UPDATE "AsbDefinition" SET "majorNumberVerticalAlign" = 'top' WHERE "numberDisplayMode" = 'boxed-top';
ALTER TABLE "AsbDefinition" DROP COLUMN "numberDisplayMode";
ALTER TABLE "AsbDefinition" ADD COLUMN "fontMajorNumberWeight" TEXT NOT NULL DEFAULT 'normal';
