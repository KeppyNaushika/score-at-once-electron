# 所有と共有 — メンバー制の残り

モデル（3ロール・利用者の削除・`AsbDefinition.userId`）は [docs/ownership-and-sharing-design.md](../docs/ownership-and-sharing-design.md)。
試験の3ロールは実装済みで、ここには**解答用紙定義・成績算出・試験外成績資料**にメンバー制を入れる計画を置く。
3ロールの実装を扱う issue はまだ無い。着手は未定。

---

## 1. メンバーテーブル

`UserExam` に倣い、実体ごとに中間テーブルを置く。

```prisma
model AsbDefinitionMember {
  id              String   @id @default(uuid())
  asbDefinitionId String
  userId          String
  /// "OWNER" | "EDITOR" | "VIEWER"
  role            String   @default("VIEWER")
  invitedAt       DateTime @default(now())
  /// 招待した人。所有者を最初に作るときは null
  invitedBy       String?
  createdAt       DateTime @default(now())
  updatedAt       DateTime @updatedAt

  asbDefinition AsbDefinition @relation(fields: [asbDefinitionId], references: [id], onDelete: Cascade)
  user          User          @relation(fields: [userId], references: [id], onDelete: Cascade)
  inviter       User?         @relation("AsbDefinitionMemberInviter", fields: [invitedBy], references: [id], onDelete: SetNull)

  @@unique([asbDefinitionId, userId])
  @@index([asbDefinitionId])
  @@index([userId])
}
```

`GradeMember` / `CourseworkMember` も同形。id は uuidv4、書き込みは `@@unique` を鍵に upsert する
（[docs/ownership-and-sharing-design.md](../docs/ownership-and-sharing-design.md) §4.2）。role の表記は大文字（同 §4.3）。
実行者の記録（`invitedBy`）は `SetNull`（同 §4.4）。

**解答用紙定義**: メンバー表が入ったら、`AsbDefinition.userId` を担当の受け渡しで書き換えるのをやめ、作成者の記録として残す
（同 §4.5）。編集・削除の判定はメンバー表のロールへ移す。

## 2. 前提作業：現在ユーザーの判定

操作者は `getCurrentActorUserId`（`electron-src/lib/prisma/auditActor.ts`）の1経路で得られる。残る2点は3ロールの前でも単独で価値がある。

1. `getCurrentActorUserId` を監査ログ専用の位置から出す（`prisma/` の外か、`user.ts` から呼ぶ形）
2. 認証ストアが空（未ログイン・テスト環境）のときの扱い。監査ログは `null` を「システム操作」として許すが、
   **ロール判定で `null` を許すと誰でも通ってしまう。** 権限の判定側は「不明なら拒否」にする
   （解答用紙定義の `assertAsbDefinitionEditableBy` は既にそうしている）

## 3. 移行

### 3.1 原則：今見えているものを見えなくしない

| 機能           | 現状                       | 移行で作る行                                                          |
| -------------- | -------------------------- | --------------------------------------------------------------------- |
| 解答用紙作成   | 全員に見え、担当者が変える | `userId` の人を `OWNER`、残りを `VIEWER` で全員分（今と同じに見える） |
| 成績算出       | **全員が見え、変えられる** | **全ユーザー × 全 Grade**。最古のユーザーを `OWNER`、残りを `EDITOR`  |
| 試験外成績資料 | **全員が見え、変えられる** | 同上（`Coursework`）                                                  |

メンバー表を入れると、**入れた瞬間に他の教員から見えなくなる**。現状を保つには全組み合わせを作るしかない。
（解答用紙作成の行は、計画を書いた 2026-08 には一覧が担当者で絞られていたが、今は全員に見えるので全員分を作る。
VIEWER にするか EDITOR にするかは着手時に決める。）

### 3.2 所有者は「最古のユーザー」を暫定で立てる（OWNER 裁定 2026-08-03）

**所有者ゼロで出発しない。** `Grade` / `Coursework` は誰のものか DB から分からないが、所有者が1人も居ない実体は**行き止まり**になる
——メンバー変更も削除も所有者にしかできないので、誰もそこへ到達できない。逃げ道を UI に用意するより、**その状態を作らない**方が確実である。

移行時点で最も古い `User` を暫定の所有者とする。順序は `createdAt ASC, id ASC`（rowid や挿入順に依存しない）。
**行の id は乱数の uuidv4 で振る**（[docs/unified-archive-design.md](../docs/unified-archive-design.md) §8 の規約4。
`${entityId}:${userId}` のような合成 id にしない — 計画の初版はそうしていたが、id の方針に反する）。

これは「誰が作ったかの推測」ではなく、**明示された既定値**である。権限境界ではないので、外れていても UI から所有者を足す・移すだけで済む。

**端末ごとに移行が走るので、所有者が2人になりうる。** 同期前に走った端末と同期後に走った端末とで `User` の集合が違えば、
「最古のユーザー」も違う。これは壊れではない（所有者は複数可）。同じ (実体, 利用者) の行が2端末でできても、一意キーの衝突として
ライブラリが片方を隠す（[docs/sync-secondary-unique-hazard.md](../docs/sync-secondary-unique-hazard.md)）。

### 3.3 移行後に増えたユーザーは自動では入らない

今は新しい教員を作ればその瞬間に全成績が見える。メンバー制ではそうならない。**これは意図した挙動の変化**だが、移行直後に
「新人が何も見えない」と驚かれる形で出る。対応は2択で、UI で「全員を追加」を一発でできるようにするか、「全員に公開」フラグを持つか。
**前者を推す** — フラグを足すとロールと二重の判定軸になる。

### 3.4 作成者を監査ログから復元しようとはしない

`AuditLog` には `grade.create` / `coursework.create` が操作者付きで残っているが、採用しない。

- 監査ログは保持期間で消えうる。残っている実体と残っていない実体で移行の挙動が変わる
- 「たぶんこの人が作った」と推測して所有者を決めると、**間違っていても誰も気づけない**

「最古のユーザー」との違いは**推測しているかどうか**。前者は「分からないので既定の所有者に置く」と宣言しており、
外れることが前提になっている。監査ログ推測は「作成者が分かる」という顔をして外れる。

## 4. 一覧と導線

- 一覧はメンバー行のある実体だけを返す（`some({ userId })`）
- **ロールは一覧に表示する。** 開いてから「編集できない」と分かるのは事故のもと
- 閲覧者で開いたときは編集 UI を出さない。文言は「編集できません」まで
- メンバー管理 UI は試験の `MemberInviteDialog` があるので、実体を問わず使える形に一般化するのが自然

## 5. アーカイブ

統合アーカイブ（`.sao`）は `UserExam` を含めて書き出す（[docs/unified-archive-design.md](../docs/unified-archive-design.md) §5.3）。
メンバー表も `archiveTableRegistry.ts` に役割と参照を足して同じく運ぶ（計画の初版は「メンバー行はアーカイブを越えない」としていたが、
これは旧形式の時代の前提で、統合版では当たらない）。

## 6. 段階

| 段階 | 内容                                           | 単独で価値があるか     |
| ---- | ---------------------------------------------- | ---------------------- |
| 1    | メンバーテーブル3つを新設（§1）                | —                      |
| 2    | 移行（§3）。最古のユーザーを暫定の所有者にする | —                      |
| 3    | 一覧の絞り込みとロール判定を main に置く（§4） | ある（共有が成立する） |
| 4    | メンバー管理 UI の一般化                       | ある                   |

## 7. 未決

| 論点                                 | 状況                                                                                                         |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| メンバー外が id 直指定で開けてよいか | 秘匿が目的でない以上、塞ぐ費用に見合うかで決める                                                             |
| 新規ユーザーの既定アクセス           | §3.3。「全員を追加」UI を推すが、運用次第                                                                    |
| 利用者の削除の前の移管               | 採点結果は生徒に紐づく資産でもある。削除の前に別の教員へ付け替える選択肢があると、Workspace と同じ体験になる |
