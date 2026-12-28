# 型アサーション（`as`）の片付けと歯止め

判断の軸と処方は [docs/type-assertion-guide.md](../docs/type-assertion-guide.md)。ここには、全数調査（2026-08）で
分けた群のうち残っているものと、ESLint で再発を止める段取りを置く。**完了は `as` の件数ではなく、境界が1箇所に
集約されているかで判定する。** 残りはすべて再発防止であり、「今バグを隠している」ものは見つかっていない。

## 1. 数え方

TypeScript コンパイラ API で `src` / `electron-src` / `__tests__` の `.ts` / `.tsx` を走査し、`TSAsExpression` を全件集める。

- `as const` は除く（const アサーション）
- `x as unknown as T` は外側の1件として数える
- アサート先の型に加え、**アサートされている式**（`JSON.parse(...)` か変数か）まで記録し、出所で分ける

grep では `import * as` や `as const` と区別できず、二重アサーションも二重に数えるので、件数は AST で出す。
**`as` は式ごとに出所が違うので、ファイル単位で群を割り当てない**（処方を取り違える）。

**件数は古い。** 群ごとの内訳は 2026-08-03 の計測、全体は 2026-09-09 の再計測（549件。うち `__tests__` 248）。
着手する前に上の方法で数え直すこと（2026-12 に grep で見ると、`asbDefinitionConverters.ts` の `as` は14行、
`src` + `electron-src` の `as unknown as` は30行で、どちらも下の表より減っている）。

## 2. 残っている群

| 群  | 分類                                                                | 件数（2026-08-03） | 処方                                    |
| --- | ------------------------------------------------------------------- | -----------------: | --------------------------------------- |
| B   | 文字列 → literal union（境界コンバータの適用漏れ）                  |                141 | 既存の `defineStringUnion` を境界で通す |
| C   | アーカイブ取り込み境界                                              |                 77 | 実行時スキーマ検証（#1077）             |
| D   | DB の JSON 文字列列                                                 |                  4 | C の仕組みを流用                        |
| G   | DOM の絞り込み                                                      |                 22 | 大半は据え置き                          |
| H   | ライブラリの原理的に広い型                                          |                 19 | 据え置き（受け口を1箇所に）             |
| I   | その他・慣例（reduce の初期値、widening の制御、生 SQL の結果など） |                106 | 個別に見る                              |
| F   | テスト                                                              |                233 | 最後（下記）                            |

A群（include の食い違い）と E群（ライブラリ拡張ポイントの未使用）は解消した。

### B群の中身

SQLite に enum が無いため、値の集合が固定の列はすべて `String` である。規約はこれに答えを出している
（`docs/coding-style.md` §型管理の方針）:

> **string → literal union**: SSOT を 1 ファイルに。`const XS = [...] as const` → `type X` ＋
> 型ガード `isX` ＋境界コンバータ `toX(s): X`（想定外は安全な既定へ）。実行時は境界で `toX(row.status)`。
> **union をあちこち手書きしない。**

その土台は `src/types/stringUnion.ts` の `defineStringUnion` として実装済みで、
`ScoringStatus` / `ExamStudentStatus` / `DrawingType` / `CropRegionAreaType` / `grade.types` は移行済み。

**残る143件は、この仕組みが用意されているのに通していない箇所である。** 型は59種あり、ほぼ全部が
literal union（`AnchorDirection` 7、`BorderLineStyle` 13、`AbsentMethod` 4、`PaperSize`、
`HeaderFieldType`、`*MatchingStrategy` 群 …）。

最大の集積は `electron-src/lib/prisma/asbDefinitionConverters.ts`（34件）で、
DB のフラット列から `GlobalSettings` などを復元する際にすべて `as` で絞っている。

```ts
paperSize: row.paperSize as GlobalSettings["paperSize"],
orientation: row.orientation as GlobalSettings["orientation"],
```

同ファイルには、手書きの型ガードで同じことをしている箇所もある。

```ts
const VALID_STYLES = new Set<BorderLineStyle>(["solid", "dashed", "dotted"])
const boundary =
  row.boundary !== null && VALID_STYLES.has(row.boundary as BorderLineStyle)
    ? (row.boundary as BorderLineStyle)
    : undefined
```

`Set<T>.has` が `T` しか受けないため、**型ガードを書くために `as` が要る**という転倒が起きている。
`defineStringUnion` の `is` を使えば両方消える。

### B群の処方（新設ではなく適用）

1. ASB 系の union（`BorderLineStyle` / `PaperSize` / `Orientation` / `AnchorDirection` /
   `HeaderFieldType` / `ImageObjectFit` …）を `defineStringUnion` の3点セット化する
2. `asbDefinitionConverters.ts` の復元関数（＝境界）で `to*` を通す。UI 側は union を受け取るだけになる
3. UI コールバック由来（`onValueChange={(value) => ... value as PaperSize}`, 13件）は、
   **UI で `as` するのをやめて `to*` を通す**。shadcn/Radix が `string` を返すのは仕様なので、
   ここも境界である

**注意**: B群は件数が最多だが、A群と違って**実害は出ていない**（値が集合内であるうちは `as` も `to` も
同じ結果になる）。守っているのは「DB 直書き・旧データ・アーカイブ取り込みで外れ値が入ったとき、
既定値へ倒れるか未定義動作になるか」の差である。したがって**A群の後**でよい。

### C群: アーカイブ取り込み境界 → #1077

#1077「アーカイブ取り込みの JSON に実行時スキーマ検証を入れる」の射程。3層に分かれる。

**C1. #1077 が本文で名指ししている箇所（2件）**

```
electron-src/lib/import/exam-archive/archiveExtractor.ts:194
electron-src/lib/import/coursework-archive/archiveExtractor.ts:38
    return JSON.parse(fs.readFileSync(filePath, "utf-8")) as T
```

**C2. extractor が検証なしに型を名乗る箇所（13件）** — #1077 の射程だが本文に列挙されていない。
スキーマ検証を通せば戻り値が検証済み型になり自然に消える。

| ファイル                                 | 件数 | 例                                    |
| ---------------------------------------- | ---: | ------------------------------------- |
| `grade-archive/gradeArchiveExtractor.ts` |    4 | `gradeJson as LegacyArchiveGradeData` |
| `student-archive/index.ts`               |    4 | `compatData as ExtractedArchiveData`  |
| `import/shared/legacyClassroomKeys.ts`   |    3 | `result as T`                         |
| `exam-archive/manifestValidator.ts`      |    2 | `manifest as ArchiveManifest`         |

**C3. 変換器チェーンの旧版形状掘り（60件）** — `import/transformers/` のほぼ全ファイル。定型は:

```ts
const examDataRecord = data.examData as unknown as Record<string, unknown>
```

これは **#1077 の未決事項「どこで検証するか（変換チェーンの前か後か）」の答えでそのまま増減する**。

- **前で検証**（版ごとにスキーマを持つ）→ 各 transformer の入力が旧版の実型になり、60件は消える
- **後で検証**（現行の形だけ検証）→ 1件も減らない。壊れたデータが変換器を通る

`coursework-transformers/legacyShape.ts` は既に「版ごとの旧形状を型で宣言する」方式を採っており、
前者の前例になっている。

#### 注意: `as` の数で #1077 の規模は測れない

#1077 は「JSON.parse 19箇所」を数えているが、C群75件とは**重ならない**。

```ts
// as に現れない（型注釈で名乗っている）
const boundariesData: ArchiveBoundariesData = JSON.parse(
  files["boundaries.json"] ?? "..."
)
```

型注釈による名乗りは `TSAsExpression` ではないため本調査には出ない。両方を対象にすること。

旧5種は読み込みだけの凍結した形式になったので（[docs/import-export-architecture.md](../docs/import-export-architecture.md)）、
C群と #1077 の対象はこの旧形式の読み込みだけである。統合アーカイブ（`.sao`）の `manifest.json` は `archiveManifestParser.ts` が既に検証している。

### F群: テスト

半数近く（88件）が `__tests__/screenshots/helpers/generate-images.ts` の1ファイルに集中しており、
`Record<string, unknown>` 経由でテンプレートを組み立てている。残りは主に **better-sqlite3 の生 SQL 結果**
（`as { count: number }`, `as { name: string }[]`）で、これはドライバの `.get()` / `.all()` が
`unknown` を返す以上避けられない。

テストの `as` は**本番の型安全性を損なわない**（型が間違っていればテストが落ちる）。
ただし `generate-images.ts` の88件は、テストヘルパが本番の型を使わずに独自の形を組んでいる兆候なので、
本番側（A/B群）の整理が済んだあとで見直す。**優先度は最低**。

## 3. 着手の順

| 順  | 対象                                                           | 性質           | 次の一手                                                                              |
| :-: | -------------------------------------------------------------- | -------------- | ------------------------------------------------------------------------------------- |
|  1  | B群のうち `electron-src/lib/prisma/asbDefinitionConverters.ts` | 予防・中コスト | ASB 系の union を `defineStringUnion` の3点セットへ。UI 側も同時                      |
|  2  | C群（#1077）                                                   | 設計判断が先   | 「変換チェーンの前で検証するか後か」を決める。前なら変換器の分が消える                |
|  3  | B群の残り                                                      | 予防           | 1 と同じ方式の横展開                                                                  |
|  4  | D群                                                            | 予防           | C の仕組みを流用                                                                      |
|  –  | F/G/H/I群                                                      | 据え置き       | [docs/type-assertion-guide.md](../docs/type-assertion-guide.md) §2 の基準で個別に判断 |

## 4. 歯止め（ESLint）

`no-explicit-any` は「違反ゼロにしてから error」という手順で入った。`as` に同じ手は使えない
（600件超ある）。段階を分ける。

**段階1（C群の完了後）**: 食い違い隠しが再混入しやすい形だけを禁止する。
A群の完了だけでは足りない ── 二重アサーションの大半は C群にある（本節の末尾）。

```js
"no-restricted-syntax": [
  "error",
  {
    // `x as unknown as T` — 型検査を完全に切る形。C群の解消後に有効化
    selector: 'TSAsExpression > TSAsExpression > TSUnknownKeyword',
    message: "二重アサーションは型検査を切ります。型ガードか、上流の型付けの修正で解決してください。",
  },
],
```

**段階2（B群の完了後）**: オブジェクトリテラルへの `as` を禁止する。
`@typescript-eslint/consistent-type-assertions` の `objectLiteralTypeAssertions: "never"`。
「満たしていない型を名乗る」最も危険な形を狙い撃ちできる。

**段階3**: `electron-src/lib/prisma/**` に限って `TSAsExpression` を warn にする。
A群の再発（include と型の乖離）はここでしか起きない。全体に掛けるのは D〜I群を巻き込むので行わない。

**どちらの段も先に群を潰す必要があり、ルールを先に入れることはできない。** 段階1は C群の解消（二重アサーションの大半が
アーカイブの変換器にある）、段階2は B群の完了が前提。
