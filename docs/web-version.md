# web 版の仕組み

web 版の組み立て方を置く。公開までに残っている作業と判断待ちは
[plans/web-version-release.md](../plans/web-version-release.md) にある。

---

## 原則

| 原則                                 | 帰結                                                                                                   |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| **ホストは機微データを保存しない**   | データはブラウザの OPFS にだけ置く。ホストは静的ファイルを配るだけで、サーバー側の処理も DB も持たない |
| **デスクトップ版とソースを共有する** | main の処理を書き換えずにブラウザで動かす。差し替えるのは Node / Electron 専用のモジュールだけ         |
| **ソースはすべて公開する**           | web 版だけの非公開部分を作らない                                                                       |

web 版は**1人用**。端末をまたいでデータを移すのは統合アーカイブ（`.sao`）で、
複数の教員で同じデータを採点するのはデスクトップ版の共有モードの役目。

---

## 組み立て方

```
画面（renderer/ の静的書き出し）
  └ web/page/        preload.ts を無改変で束ね、electron だけ差し替え
        │ postMessage（型は web/ipcProtocol.ts）
        ▼
Worker（web/worker/）
  └ setupAllIPCHandlers() を無改変で実行
  └ Prisma（runtime = "workerd" で generated/prisma-web へ生成）
  └ better-sqlite3 の形に包んだ sqlite-wasm（opfs-sahpool）
  └ 画像処理は wasm-vips（imageOps.ts の窓口ごと差し替え）
Service Worker（web/serviceWorker/）
  └ /__appimg/<相対パス> を OPFS の data/ から返す
```

- **画面:** デスクトップ版と同じ `renderer/` を配る。動的ルートは殻（param `__`）を
  1枚だけ書き出し、実 id の URL は `src/lib/routeShell.ts` の `toRouteShellPath` で
  殻へ読み替える。この規則の出どころはここだけ。
- **DB:** 包み（`web/worker/betterSqlite3Shim.ts`）の上で、本物の
  `@prisma/adapter-better-sqlite3` を動かす。おかげで成績ロックの関所
  （`sqliteConnection.ts`）、初期スキーマと migration の適用、初期データの投入が
  デスクトップ版と同じコードを通る。新規 DB の `_prisma_migrations` は、名前と checksum
  までデスクトップ版と一致する。
- **ファイル:** `fs/promises` を OPFS の実ファイル階層で差し替える（仮想パス
  `/opfs/<rest>` ↔ OPFS 直下の `<rest>`）。メモリには持たない。`open` の FileHandle は、
  読みは `File.slice`、書きは `createSyncAccessHandle`（`web/worker/opfsFileHandle.ts`）。
  - 画面で選んだファイルは `File` のまま Worker へ渡し、仮想パスに結び付ける。
  - 保存ダイアログの先へ書いたファイルは、OPFS の置き場に書いて閉じた時点で、`File` のまま
    ダウンロードとして画面へ渡す（写さない。置き場は10分後と次の起動時に消す）。
- **1タブ制御:** opfs-sahpool はファイルを1タブで専有するので、Worker を起動する前に
  Web Locks を取る。2つ目のタブでは起動しない。
- **画像処理:** `electron-src/lib/imageOps.ts` の窓口ごと `web/worker/imageOpsVips.ts`
  （wasm-vips）に差し替える。sharp の処理の段を同じ順・同じ引数で写してあり、全関数で
  sharp と出力が一致することを `__tests__/web/imageOpsVipsParity.test.ts` が縛る。
  wasm-vips は COOP/COEP を要し、最初に画像を扱うときに読む。デスクトップ版は sharp のまま。
- **`.sao`:** zip は自作の読み書き（`archiveZipWriter.ts` / `archiveZipReader.ts`、圧縮だけ fflate）。
  FileHandle で位置を指定して読み書きするのでファイル全体をメモリに載せず、4GB を超えるものは
  ZIP64 で書く（2GiB 超の取り込みも通る）。中の SQLite はファイルとして開かず中身をメモリで
  扱う（`archiveDatabaseImage.ts`）。デスクトップ版も同じコードで、archiver は外した。書き出しの作業者は、デスクトップ版は utilityProcess、
  web 版は同じ Worker の中で走らせる（DB は1つの Worker しか開けない）。旧形式5種は
  web では選んだ時点で断り、デスクトップ版で `.sao` にしてから持ち込んでもらう。
- **開くダイアログ:** Worker の `dialog.showOpenDialog` が画面に選択を頼み、画面が
  `<input type="file">` を出す。ユーザー操作の有効期間が切れていたら案内のボタンで選ばせる。
  フォルダは選ばせない（フォルダを選ぶ経路はどれも書き出し先を決めるもので、保存の領域を返す）。
- **印刷と PDF:** オフスクリーンのウィンドウの代わりに、画面の見えない `iframe` で
  `print()` する（ベクタのまま）。PDF のファイルは印刷ダイアログの「PDF に保存」に任せる。
  窓口は `electron-src/lib/printUtils.ts` で、web では `web/worker/htmlPrinting.ts` に差し替える。
- **差し替え:** モジュール名の差し替えと、ファイル単位の差し替え（`imageOps.ts`・`printUtils.ts`）は
  `scripts/web/buildWorker.mjs` の表にまとめてある。
- **web で出さない機能:** 押してから失敗させず、画面で出し分ける（描画では `useIsWebRuntime`、
  イベントの中では `isWebRuntime`）。
  - 同期設定の画面（サイドバーの項目ごと。共有モード・共有フォルダ・データフォルダの設定・同期）と、その使い方ガイドは
    出さない。web 版は1人用で、共有はデスクトップ版の役目。
  - 「消灯時に自動フルスクリーン」は出さない（ブラウザの全画面は利用者の操作が要り、無操作で
    消灯するときには入れない）。
  - プロジェクターモードは、画面消灯の抑止をブラウザの Screen Wake Lock で行う
    （`src/hooks/useScreenWakeLock.ts`。ページが見えている間だけ効く）。オン・オフはデスクトップ版と
    同じくアプリを開いている間だけ覚えるので、再読み込みするとオフに戻る。
  - AI 採点はサイドバーに出さず、`/ai-grading` を直に開くと使えない理由を出す（出すかは「判断待ち」）。
  - 一覧の「読み込み」は `.sao` だけを受け付け、旧形式5種と外部形式（`.hsz`・`.dat`）は選んだ
    時点で断る。使い方ガイドも web では「デスクトップ版で `.sao` にしてから」と案内する。
- **web かどうか:** ビルドではなく実行時に、入口が立てる大域の `scoreAtOnceWeb` で
  見分ける（画面と Worker の両方で立てる）。使っているのは画像 URL の規則
  （`src/lib/appImageUrl.ts`）と `.sao` の書き出しの作業者の起こし方。

手元で試す:

```bash
npx next build && npm run web:build && npm run web:serve   # http://127.0.0.1:4173
```
