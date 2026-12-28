# main 側の計算専用 IPC を撤去する（残り）

規約: [docs/coding-style.md](../docs/coding-style.md)「DB 由来データを計算した値の扱い」——
**計算値を main で作って renderer へ渡さない。** 件数も存在判定も計算値で、「集約だから例外」は無い
（例外は同節の名指しの一覧だけ）。

> **⚠️ 判定基準の訂正（2026-08-02）** — 当初は「renderer が入力を持っておらず DB の集計（count / 存在判定）が
> 要るなら正当」としていた。**この但し書きが誤り。** 判定者が作った例外だった。下の「再判定を待つもの」は
> この訂正で保留に落としたもので、正当と判定したものではない。

## 済んだこと（要約）

経緯は #1117 とコミットにある。今の姿を理解するのに要る点だけ残す。

- `grade:calculateSourceMaxScore`・`get-exam-progress`・`export.onExportProgress`（受信側だけの残骸）を撤去した
- 個人成績表の統計は renderer の `computeReportData` 1本に寄せた。main は元データ（`ReportPopulation` ほか）だけを返す
- 上方修正／下方修正の矢印は、境界の配列の添字ではなく `minPercentage` の大小で決める（`resolveOverrideDirection`）。
  配列順は表示順でしかない
- `calculateActualScore` を純粋モジュール（今は `src/lib/shared/actualScore.ts`）へ移し、小計の純粋版を足し、
  `getRawScore` を同期化した（生徒×データソースごとの DB クエリが消えた）
- `_count`（本番9箇所）と縮小射影の `select`（280箇所）を撤去した。機密の除去は `select` でなく `omit` で書く
- 満点のライブ算出と設問割り当ての取得が同じ行を2回引いていたのを、`subtotalWithQuestionAssignmentsInclude` 1本に畳んだ

---

## 1. 成績算出の取得と計算を分ける（Step 5・6）

**いまの状態（2026-12 に確認）:** 取得は `electron-src/lib/shared/calculations/gradeCalculationContext.ts`
（`buildGradeCalcContext`。`prisma` を import する）に、計算は同じフォルダの `gradeCalculator.ts` /
`gradeSourceFit.ts` に分かれたが、**取得がまだ `shared/calculations/` の中にあり**、`grade:calculateGrades` /
`grade:computeSourceFits` の2本の IPC が残っている（`gradeHandlers.ts`・`gradeApi.ts`）。
以下の行番号は計画を書いた時点（2026-08）のもので、ファイルの分け方が変わったため当たらない。

### 1.1 手順

**Step 5 — 取得と計算をファイルで分ける**

1. 取得（`buildGradeCalcContext`）を `electron-src/lib/prisma/` 側（例: `gradeCalcFetcher.ts` の `fetchGradeCalcInput(gradeId)`）へ移す。
   出口で `serializePrisma` を1回通す。**`orderBy` は1つも落とさない**（§1.2）
2. 素点の行列の組み立てを純粋・同期の関数にする
3. `gradeCalculator.ts` を `computeGrades(input, options?)` / `computeSourceFits(input)` にし、`shared/calculations/` から prisma の import を無くす
4. main の中の呼び出し（Excel の成績出力の `gradeDataFetcher.ts`、確定の `gradeFrozenScore.ts`）は「取得 → 計算」の2行にする。**IPC はまだ変えない**
5. `gradeCalculator.test.ts` の prisma などのモックを外し、入力を直接渡す形にする（作業量の大半はここ）

**Step 6 — IPC の付け替え**

- 6a（先に計測）: 一時的に `grade:getCalcInput` を生やし、行の入った DB で `JSON.stringify(input).length` と renderer の実行時間を測る
- 6b: renderer に `useGradeCalculation`（取得1回＋`useMemo` で計算）を足し、消費者（`useGradeResults`・`useDataSources`・`ConstraintRulesEditor`）を移す。
  上書き1セルの編集のたびに IPC を往復していたのが、再フェッチなしの再計算になる
- 6c: `gradeHandlers.ts` / preload から2本を消す。`npx knip` で残骸を確かめる

**IPC 境界は2案。** A: 取得結果をそのまま返し renderer が丸ごと計算する（main に計算が残らない）。
B: main が素点の行列まで縮約する（`O(N·D)` に縮むが、素点の組み立て＝計算が main に残る）。**A で進め、6a の実測で
重すぎれば B へ落とす。** 差は「取得が縮約関数を1つ呼ぶか」だけなので、Step 5 は両案に共通の投資になる。

### 1.2 分けると静かに壊れるところ

- **入力の順序が結果を変える。** `gradeStudent` の `orderBy: [{customOrder}, {createdAt}]` が素点の行の順を決め、
  欠席の推定（equipercentile / zscore / regression）が行の順に依存する。`estimationSources` の `orderBy: { order: "asc" }` も同じ
- **`RawScoreMatrix` はクラス**（Map を内部に持つ）。structured clone はメソッドを運ばないので、境界を越えるなら行の配列を運んで受け側で組み直す
- **Decimal**: 経路上の Decimal 列（`GradeDataSource.weight`・`absentRatio`・`absentOffset`、`GradeItemBoundary.minPercentage`、
  `GradeFrozenScore` の3列、`CourseworkItem.maxScore`、`CourseworkScore.score`・`adjustment`、`CourseworkLetterScale.score`、
  `QuestionScore.partialScore`、`ScoreDecision.score`）は、今は参照点ごとに `Number()` を挟んでいる。取得の出口で `serializePrisma` を1回通せば足りる
- 呼び出し元は3系統（IPC・Excel の成績出力・確定）。後ろの2つは main の中で完結するので、IPC のペイロードを払わない

### 1.3 リスク

| #   | リスク                                                                                                                              | 検証方法                                                                                                                                         |
| --- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| R1  | `getRawScore` 同期化で subtotal のクロス試験フィルタ（`subtotalCalculator.ts:242-249`。SubtotalGroup が複数試験で共有される）を壊す | `__tests__/calculations/subtotalCalculator.test.ts:73-220`。**「同一 SubtotalGroup を 2 試験で共有」ケースは既存テストに無いので新規追加が必要** |
| R2  | 行順依存（§1.2）。`orderBy` を落とすと推定値が静かに変わる                                                                          | `__tests__/grade/unit/gradeCalculator.test.ts:559-1194`                                                                                          |
| R3  | `applyFrozen`。`gradeFrozenScore.ts:53` が `false` で呼ぶ契約を壊すと再確定が確定値を焼き直すだけになる                             | `__tests__/grade/integration/gradeFrozenScore.test.ts`                                                                                           |
| R4  | `isStale` 判定の丸め（`:361` `roundForCompare`、`:654-657`）。Decimal→number の経路が変わると `sameNumber` が誤検知しうる           | 同上。Decimal を string で渡す経路を作らない                                                                                                     |
| R5  | `estimationSources`（`:55`, `:204-206`, `:330-342`）の順序と兄弟除外（`siblingGroupKey` `:276-288`）が IPC 越しで崩れる             | **`computeSourceFits` の直接ユニットテストは存在しない。新規に必要**                                                                             |
| R6  | `treatExpectedAsMissing`（`:238-251`）。`ExamStudent.status` を select から落とすと見込→欠測が効かなくなる                          | `__tests__/grade/integration/gradeExamStudentScope.test.ts`                                                                                      |
| R7  | `RawScoreMatrix` がクラス（`rawScoreMatrix.ts:49`）。IPC を跨ぐとメソッドが消える                                                   | 行配列だけを運び受信側で再構築                                                                                                                   |
| R8  | `Date` → ISO 文字列。`serializePrisma.ts:33` が `Date` を string にする                                                             | `GradeCalcInput` 型で `frozenAt: Date \| string` を明示                                                                                          |
| R9  | IPC ペイロード肥大（案 A の場合）                                                                                                   | Step 6a で実測                                                                                                                                   |
| R10 | 削除漏れ。IPC を消すなら handler / preload / d.ts を同時に                                                                          | `npx knip`                                                                                                                                       |

### 1.4 既存テストで守られている範囲

| ファイル                                                | 行数 | 守っているもの                                                                                                                                       | 分割での扱い                                                                                      |
| ------------------------------------------------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `grade/unit/gradeCalculator.test.ts`                    | 1667 | `calculateGrades` 全般。ただし prisma client を丸ごと `vi.mock`（`:47-64`）し、`subtotalCalculator`(`:13`) と `calculateActualScore`(`:20`) もモック | **最大の改修対象**。分割後は `GradeCalcInput` フィクスチャを直接渡せるのでモック 3 本が全部消える |
| `grade/integration/gradeExamStudentScope.test.ts`       | 165  | 実 DB。孤児採点行が算入されないこと                                                                                                                  | import パス変更のみ                                                                               |
| `grade/integration/gradeCourseworkStudentScope.test.ts` | 155  | 実 DB。名簿外生徒の点数が混ざらないこと                                                                                                              | 同上                                                                                              |
| `grade/integration/gradeFrozenScore.test.ts`            | 369  | 確定・解除・再確定・stale                                                                                                                            | 同上                                                                                              |
| `calculations/subtotalCalculator.test.ts`               | —    | `getCropSubtotals*` をモックして小計計算                                                                                                             | 純粋版のテストへ寄せる                                                                            |
| `calculations/scoreResolution.test.ts`                  | —    | リゾルバ・旧 status 耐性                                                                                                                             | 影響なし                                                                                          |

**ノーガード領域**（grep で 0 件確認済み）: `computeSourceFits` の単体テスト、`buildGradeCalcContext` の直接テスト。

---

## 2. 再判定を待つもの

当初「正当」と判定し、冒頭の訂正で保留に落とした。**どれも、main で件数・存在・集計を作って返している。**
再判定は「行を渡し切って renderer で数えられるか」で行い、無理なら OWNER に名指しの例外として認めてもらう
（[docs/coding-style.md](../docs/coding-style.md) の例外の一覧。「〜な場合は例外」という基準は書かない）。

#### `export:getExcelPreviewData`

- 実装: `exportHandlers.ts:338-405` → `export/excel/dataFetcher.ts:73-225`
- 08-export が保持するのは Exam と ExamStudent 一覧だけ（`useExportPage.ts:277-297`）。QuestionScore / ScoreDecision / CropRegion / CropSubtotal を一切持たない
- ScoreDecision は **preload API 自体が存在しない**
- むしろこの IPC は「元データを返して renderer が派生計算する」正しい形の入口として機能しており、`useItemAnalysis.ts:9,24-38` が返却値から項目分析を renderer 側で算出している

#### `get-exam-decision-summary`

- 実装: `scoreDecisionSummary.ts:25-344`
- 入力が「**全採点者**の QuestionScore ＋ ScoreDecision ＋ CropRegionAssignment ＋ UserExam ＋ 答案画像の distinct 受験者」
- 07 画面が読む QuestionScore は**ログインユーザー分のみ**（`ScoringData/utils/dataLoader.ts:11-19`）。競合検出には他採点者の行が必須で、構造的に持てない
- main 側に列を絞る性能上の判断コメントあり（`:47-48`「試験全体で数万行になりうるので、リゾルバに要る列だけを引く」、`:185`）

#### `getStudentAnswerScoreSummary`

- 実装: `studentAnswer/crud.ts:547-576`、実体は `countStudentAnswerScoreData`（同 479-542）
- **ほぼ count / distinct findMany 4 本**。純粋計算は `hasScoreData` の OR 判定 3 行だけ
- 呼び出し側にも理由が明記（`DeleteConfirmationModal.tsx:58-59`「全マス分を先読みすると採点データ量に比例して重くなる」）

#### `grade:classroomRemovalPreview` / `coursework:classroomRemovalPreview`

- 実装: 双方とも `rosterManager.ts:300-319`（実体は `computeExclusiveStudents` 同 268-294）
- `StudentClassroomMembership` を 2 回引いて差集合の件数を返すだけ
- **実削除 `rosterRemoveClassroom`（同 334-336）と同一関数で件数を出しており、予告と実行の一致が保証されている。** renderer 再実装はこの一致を壊す
- main は grade 未登録の学級在籍者も母数に含む（`:273-279`）ので、renderer の grade 生徒集合とは母集団が一致しない

---

---

## 3. 付随して見つかった別件

- **削除プレビューの件数が過大になりうる。** `rosterManager.ts` の `computeExclusiveStudents` は学級の在籍者を
  GradeStudent / CourseworkStudent で絞っていない（2026-12 に確認。まだ絞っていない）。実削除は登録者だけを
  対象にするので、確認の「△名が削除されます」が実際より多く出る
- **`getExcelPreviewData` の二段の縮小射影。** `exportHandlers.ts` が `fetchExportData` の結果を IPC 用に手で縮め、
  `useExcelPreview.ts` がさらに `ExcelPreviewRow` へ写し直している。規約の「表示のために小さくする縮小 Pick」に当たる
- **性能（2026-08-02 のレビュー）:** `subtotalCalculator.ts` が生徒×小計ごとに試験全体の採点配列を絞り直している（二乗。
  生徒 id の索引を呼び出し側で1回作って渡す形にしないと消えない）。採点済み答案の PDF（`pdfExport.ts`）だけ、生徒×領域の
  クエリのまま。どちらも 2026-12 時点で直したかは確かめていない

## 4. 自動テストの無い経路

**個人成績表の経路**（取得・プレビュー描画・`generatePrintHtml`）には自動テストが無い。IPC の返却形状を広く変えた
（`_count`→`.length`、注釈の include の統合、`cropSubtotals` の同梱）ので、次も実画面での確認に頼っている:
07 の注釈（個別・一覧・ブラウザ）、05 の答案枚数、成績・資料の件数表示、04 の割り当ての対応表、成績の結果表
（`ResultsTable` / `EditableGradeLabel` の描画）。
