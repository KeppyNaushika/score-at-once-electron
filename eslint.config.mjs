import js from "@eslint/js"
import typescriptEslint from "@typescript-eslint/eslint-plugin"
import typescriptParser from "@typescript-eslint/parser"
import reactHooksPlugin from "eslint-plugin-react-hooks"

/**
 * 素の <button> を止める（react-aria の Button を使う）。react-aria の押下（onPress）は
 * マウス・タッチ・キーボードの押し方を揃える。eslint-plugin-react は入れていないので、
 * この1つだけをここに書く
 */
const rawButtonPlugin = {
  rules: {
    "no-raw-button": {
      meta: {
        type: "problem",
        schema: [],
        messages: {
          rawButton:
            "素の <button> は使わず、@/components/ui/button の Button（onPress）を使ってください（react-aria の押下がマウス・タッチ・キーボードの押し方を揃えるため）。",
        },
      },
      create(context) {
        return {
          JSXOpeningElement(node) {
            if (
              node.name.type === "JSXIdentifier" &&
              node.name.name === "button"
            ) {
              context.report({ node, messageId: "rawButton" })
            }
          },
        }
      },
    },
  },
}
import nextPlugin from "@next/eslint-plugin-next"
import simpleImportSort from "eslint-plugin-simple-import-sort"
import * as fs from "fs"

/** fs の同期版の関数名（下の「main のファイル操作は非同期で書く」で使う） */
const SYNC_FS_FUNCTION_NAMES = Object.keys(fs).filter((name) =>
  name.endsWith("Sync")
)

export default [
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "**/main/**",
      "**/.next/**",
      "**/.next-e2e/**",
      "**/.next-screenshot/**",
      "**/out/**",
      "renderer/**",
      "web-dist/**",
      "**/public/**",
      "**/scripts/**",
      "**/generated/**",
      // shadcn が入れた部品は、原則としてそのまま使う（OWNER 2026-12-05）。
      // aria-vega 版のうち、そのままではこのプロジェクトの lint を通らない部品だけを、
      // 手を入れずに名指しで外す（alert-dialog: 使わない型の import、avatar: <img>）
      "src/components/ui/alert-dialog.tsx",
      "src/components/ui/avatar.tsx",
    ],
  },
  js.configs.recommended,
  {
    files: ["**/*.{js,jsx,ts,tsx}"],
    languageOptions: {
      parser: typescriptParser,
      parserOptions: {
        ecmaVersion: "latest",
        sourceType: "module",
        ecmaFeatures: {
          jsx: true,
        },
      },
      globals: {
        window: "readonly",
        document: "readonly",
        console: "readonly",
        fetch: "readonly",
        setTimeout: "readonly",
        clearTimeout: "readonly",
        setInterval: "readonly",
        clearInterval: "readonly",
        requestAnimationFrame: "readonly",
        cancelAnimationFrame: "readonly",
        HTMLElement: "readonly",
        HTMLDivElement: "readonly",
        HTMLInputElement: "readonly",
        HTMLCanvasElement: "readonly",
        HTMLImageElement: "readonly",
        MouseEvent: "readonly",
        KeyboardEvent: "readonly",
        WheelEvent: "readonly",
        TouchEvent: "readonly",
        DragEvent: "readonly",
        File: "readonly",
        FileReader: "readonly",
        Blob: "readonly",
        URL: "readonly",
        Image: "readonly",
        Node: "readonly",
        NodeJS: "readonly",
        React: "readonly",
        JSX: "readonly",
        Promise: "readonly",
        Map: "readonly",
        Set: "readonly",
        WeakMap: "readonly",
        WeakSet: "readonly",
        Intl: "readonly",
        process: "readonly",
        require: "readonly",
        module: "readonly",
        __dirname: "readonly",
        __filename: "readonly",
        exports: "readonly",
        Buffer: "readonly",
        global: "readonly",
        MutationObserver: "readonly",
        ResizeObserver: "readonly",
        IntersectionObserver: "readonly",
        localStorage: "readonly",
        sessionStorage: "readonly",
        navigator: "readonly",
        location: "readonly",
        history: "readonly",
        crypto: "readonly",
        atob: "readonly",
        btoa: "readonly",
        performance: "readonly",
      },
    },
    plugins: {
      "@typescript-eslint": typescriptEslint,
      "react-hooks": reactHooksPlugin,
      "@next/next": nextPlugin,
      "simple-import-sort": simpleImportSort,
    },
    rules: {
      // React Hooks
      "react-hooks/rules-of-hooks": "error",
      // 違反ゼロにしたので error。依存を偽る抑制コメントは置かず、
      // 「effect から最新の props を読むが再実行の引き金にはしない」箇所は
      // useEffectEvent を使う（ref での代用は宣言順に依存するため避ける）。
      "react-hooks/exhaustive-deps": "error",

      // React Hooks（v7 の React Compiler 由来ルール）
      // recommended は 16 ルールだが上2つしか有効化していなかったため追加する。
      // 既存の違反を先に潰す必要があるので、いったん全て warn で可視化し、
      // 件数がゼロになったものから error へ引き上げる方針。
      //
      // 違反ゼロにしたので error（再混入を止める）
      "react-hooks/set-state-in-render": "error",
      "react-hooks/static-components": "error",
      "react-hooks/immutability": "error",
      "react-hooks/refs": "error",
      // effect の使いどころは docs/coding-style.md「effect の使いどころ」を参照。
      //
      // このルールが判定しているのは setState を含む関数の定義位置であって、await の
      // 有無ではない。effect の外で定義した関数を effect から呼ぶと違反になり、同じ
      // 処理を effect の中に書けば出ない。**effect の中の関数へ包み直して違反だけ
      // 消すことは禁止**（実行時の挙動が変わらないため、痕跡の残らない
      // eslint-disable になる）。取得は useQuery へ、派生値は useMemo へ移すこと。
      //
      // 違反ゼロにしたので error（再混入を止める）
      "react-hooks/set-state-in-effect": "error",
      // 違反ゼロにしたので error（再混入を止める）
      "react-hooks/error-boundaries": "error",
      "react-hooks/globals": "error",
      "react-hooks/purity": "error",
      "react-hooks/use-memo": "error",
      "react-hooks/config": "error",
      "react-hooks/gating": "error",
      "react-hooks/incompatible-library": "error",
      "react-hooks/unsupported-syntax": "error",
      // React Compiler 未導入のため実害なし。導入を決めたら有効化する
      // "react-hooks/preserve-manual-memoization": "warn",  // 3件

      // TypeScript
      "no-unused-vars": "off",
      // 違反ゼロにしたので error。warn だと check-all が通ってしまい、
      // 消し忘れた import が残ったままコミットまで到達する
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          ignoreRestSiblings: true,
        },
      ],
      // 違反ゼロにしたので error（コード規約の「any は原則禁止」を機械的に担保する）
      "@typescript-eslint/no-explicit-any": "error",

      // Next.js
      // プラグインを登録するだけではルールは有効にならないため個別に指定する。
      "@next/next/no-html-link-for-pages": "off",
      // 画像は next/image を使う。生の <img> が要るのは canvas 描画のために
      // HTMLImageElement を ref で掴む場合だけで、そのファイルは下で名指しする。
      "@next/next/no-img-element": "error",
      "@next/next/no-assign-module-variable": "error",
      "@next/next/no-sync-scripts": "error",
      "@next/next/no-document-import-in-page": "error",
      "@next/next/no-head-import-in-document": "error",
      "@next/next/no-script-component-in-head": "error",
      "@next/next/no-duplicate-head": "error",
      "@next/next/inline-script-id": "error",

      // General
      "no-console": "off",
      "no-undef": "off", // TypeScript handles this

      // ESLint 10 の recommended で新規に有効化されたルール。違反ゼロにしたので error。
      "no-useless-assignment": "error", // 読まれない代入
      "preserve-caught-error": "error", // catch した原因を cause で引き継いでいない

      // Import sorting
      "simple-import-sort/imports": "error",
      "simple-import-sort/exports": "error",

      // 型として使うだけの import を `import type` で明示させる。消える import で
      // あることを読む側に示し、リポジトリ全体で書き方を揃える。
      //
      // 下の no-restricted-imports の前提ではない（あちらは単独で importKind を
      // 見るので、型のつもりの値 import は素で捕まる）。ここで揃えておく利点は、
      // 境界に引っかかった分を1件ずつ手で直さずに --fix で済むこと。
      "@typescript-eslint/consistent-type-imports": [
        "error",
        { prefer: "type-imports", fixStyle: "separate-type-imports" },
      ],

      // 型注釈に埋め込むインライン型 import（`import("./x").Foo`）を禁止する。
      // 型の一部でありモジュール解決の走査から漏れるため、knip 等の静的解析が
      // 参照を検出できず、実際には使われている型を未使用と誤判定する（#1082/#1083）。
      // grep もできない。トップレベルの `import type { Foo } from "./x"` を使う。
      // セレクタの TSImportType は型注釈側の記法のみを指し、実行時の動的 import
      // （ImportExpression）は別ノードなので影響しない。
      // Node 組み込み（path/fs/os/crypto）と exceljs は名前空間 import に統一する。
      // 呼び出し箇所に出自を残すのが目的で、`crypto.randomUUID()` は `Math.random()`
      // ではないことを、`os.tmpdir()` は OS の一時ディレクトリであることを、
      // `path.join()` は配列の join ではないことをその場で示す。
      // 名前付き import にすると `randomUUID()` `tmpdir()` `join()` となり出自が消える。
      // 型のみの import（`import type { Stats } from "fs"` 等）は対象外。
      "no-restricted-syntax": [
        "error",
        {
          selector: "TSImportType",
          message:
            'インライン型 import は使わず、トップレベルの `import type { X } from "..."` を使ってください（静的解析が参照を追えなくなります）。',
        },
        {
          selector:
            'ImportDeclaration[importKind!="type"][source.value=/^(node:)?(path|fs|os|crypto)$|^exceljs$/] > ImportSpecifier[importKind!="type"]',
          message:
            'path / fs / os / crypto / exceljs は名前空間 import に統一してください（例: `import * as path from "path"` → `path.join()`）。呼び出し箇所に出自を残すためです。',
        },
        {
          selector:
            'ImportDeclaration[importKind!="type"][source.value=/^(node:)?(path|fs|os|crypto)$|^exceljs$/] > ImportDefaultSpecifier',
          message:
            'path / fs / os / crypto / exceljs は default ではなく名前空間 import に統一してください（例: `import * as fs from "fs"`）。',
        },
        {
          selector:
            'ImportDeclaration[source.value=/^(node:)?fs\\u002Fpromises$/] > :matches(ImportNamespaceSpecifier, ImportDefaultSpecifier)[local.name="fs"]',
          message:
            '同期版の `fs` と区別がつかないため、`import * as fsPromises from "fs/promises"` としてください。',
        },
        {
          // 書き込みは必ず `defineMutation` を通す。あちらが `meta`（何を取り直すか・
          // 失敗したら何と言うか）を必須にしているので、直書きを許すと meta の無い
          // 書き込みが作れてしまう。無効化とトーストは QueryProvider の
          // MutationCache が meta を見て行うため、無い書き込みは黙って取り直さない。
          //
          // TanStack の `meta` は optional 宣言なので、型注入では必須にできない
          // （実測で確認）。入口を1つに絞ることでしか塞げない。
          selector:
            'CallExpression[callee.name="useMutation"] > ObjectExpression',
          message:
            "useMutation にオブジェクトを直接渡さないでください。src/queries の defineMutation を通してください（meta の書き忘れを型で止めるため）。",
        },
        {
          // shadcn の Checkbox は一部だけ（indeterminate）のときも色の無い ✓ を描き、
          // 全部選んだときと見分けにくい。ui は CLI のまま置くので、横棒は外の部品で足す
          selector:
            'JSXOpeningElement[name.name="Checkbox"] > JSXAttribute[name.name="isIndeterminate"]',
          message:
            "一部だけ選んでいる状態を出す Checkbox は、src/components/common/CheckboxWithIndeterminateMinus を使ってください（ui の Checkbox は一部だけのときも ✓ を描くため）。",
        },
        {
          // react-aria の押下（onPress）はマウス・タッチ・キーボードの押し方を揃える。
          // onClick はその仕組みに乗らない古い書き方なので、ボタンの部品には渡さない
          selector:
            'JSXOpeningElement[name.name=/^(Button|LinkButton|TooltipButton|StepNextButton|ButtonShowingUnavailableReason|AriaButton|Toggle|ToggleGroupItem)$/] > JSXAttribute[name.name="onClick"]',
          message:
            "ボタンの部品には onClick でなく onPress を渡してください（react-aria の押下がマウス・タッチ・キーボードの押し方を揃えるため）。",
        },
      ],
    },
  },
  {
    // renderer から main へは型しか通さない。値を import すると、DB 接続や
    // ネイティブモジュールを抱えた main のモジュールが renderer のバンドルへ
    // 入り込む。型を通す設計は値も通せてしまい、tsc に両者を区別する機能は
    // 無いのでここで塞ぐ（`@typescript-eslint/consistent-type-imports` が前提）。
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          // 動的ルートの param は URL のパスから読む。静的書き出し（web 版）では
          // 動的ルートが仮の値 "__" の殻1枚に畳まれ、useParams はその仮の値を返す。
          // ルールは1つの設定にまとめないと後の files 指定で上書きされるので、ここに置く。
          paths: [
            {
              name: "next/navigation",
              importNames: ["useParams"],
              message:
                'useParams は使わず、`import { useRouteParams } from "@/hooks/useRouteParams"` を使ってください（静的書き出しでは useParams が実際の URL でなく仮の値 "__" を返すため）。',
            },
          ],
          patterns: [
            {
              group: ["@/electron-src/**", "**/electron-src/**"],
              allowTypeImports: true,
              message:
                "src から electron-src へは型のみ import できます（`import type` を使う）。両側で同じ結果を出す必要のある計算は electron-src の外（`src/lib/shared/`）へ出してください。例外一覧は段階14 で無くなりました。",
            },
          ],
        },
      ],
    },
  },
  {
    // shadcn の部品に足りないものは外の部品で足す（docs/coding-style.md）。ui は CLI で
    // 入れたまま置くので、ui の部品を直接使うと足したものが抜ける。足す側の1ファイルだけは
    // ui の部品を使ってよい（名指しで外す）
    files: ["src/**/*.{ts,tsx}"],
    ignores: [
      "src/components/common/TooltipTriggerIgnoringRestoredFocus.tsx",
      // shadcn の部品どうしの中（sidebar の畳んだメニューなど）は CLI が書いたまま置く
      "src/components/ui/**",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@/components/ui/tooltip",
              importNames: ["TooltipTrigger"],
              message:
                "ui の TooltipTrigger は使わず、src/components/common/TooltipTriggerIgnoringRestoredFocus を使ってください（窓を閉じて戻ったフォーカスで Tooltip が開くのを止めるため）。",
            },
          ],
        },
      ],
    },
  },
  {
    // 素の <button> を止める。例外は OWNER の指定を受けて名指しでここに足す（2026-12-20 指定）。
    // どちらも dnd-kit の掴む要素で、react-aria の Button は押し始め（pointerdown）の伝わりを
    // 止めるので、ボタンの上からドラッグを始められなくなる
    files: ["src/**/*.tsx"],
    ignores: [
      // PDF ツールのページの回転・除外（狭いカードではボタンがカードの大部分を覆う）
      "src/components/pdf-tools/export-panel/PageCardActions.tsx",
      // 小計点グループの並べ替えの取っ手（dnd-kit が押し始めとキー操作の属性をじかに付ける）
      "src/components/subtotal-groups/components/SortableSubtotalGroupCard.tsx",
      // shadcn の部品は CLI が書いたまま置く
      "src/components/ui/**",
    ],
    plugins: { "raw-button": rawButtonPlugin },
    rules: { "raw-button/no-raw-button": "error" },
  },
  {
    // main の画像処理は imageOps.ts の窓口だけを通す。web 版はこの1ファイルの中身を
    // wasm-vips に差し替えるので、窓口の外で sharp を直接呼ぶと web 版だけが動かなくなる
    // （型検査では捕まらない）。sharp を import してよいのは窓口の1ファイルだけ。
    files: ["electron-src/**/*.ts"],
    ignores: ["electron-src/lib/imageOps.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "sharp",
              message:
                "sharp は直接使わず、electron-src/lib/imageOps.ts の関数を通してください（web 版はこの窓口の中身だけを wasm-vips に差し替えるため）。",
            },
          ],
        },
      ],
    },
  },
  {
    // main のファイル操作は非同期で書く（`fs/promises`）。web 版は main のコードを
    // ブラウザの Worker で動かし、保存先の OPFS にはファイルを同期で開く手段が無いため、
    // 同期の fs を呼ぶ経路は web 版で動かない（型検査では捕まらない）。
    // 例外は web 版に載せないものだけで、判断基準ではなく対象の名指しで管理する。
    // 増やすときは OWNER の指定を受けてこの ignores に足す。
    files: ["electron-src/**/*.ts"],
    ignores: [
      // デスクトップの入口と、画面の静的書き出しの配信
      "electron-src/index.ts",
      "electron-src/lib/rendererFiles.ts",
      // NAS 同期（web 版は1人で使うので同期を持たない）
      "electron-src/lib/sync/**",
      // 旧形式5種と外部形式の取り込み（web 版へはデスクトップ版で .sao にして持ち込む）
      "electron-src/lib/import/asb-archive/**",
      "electron-src/lib/import/coursework-archive/**",
      "electron-src/lib/import/exam-archive/**",
      "electron-src/lib/import/student-archive/**",
      "electron-src/lib/import/merge/**",
      "electron-src/lib/import/external-formats/**",
    ],
    rules: {
      "no-restricted-properties": [
        "error",
        ...SYNC_FS_FUNCTION_NAMES.map((property) => ({
          object: "fs",
          property,
          message: `fs.${property} は使わず、fs/promises の非同期版を使ってください（web 版の保存先 OPFS にはファイルを同期で開く手段が無いため）。有無の確認は electron-src/lib/pathExists.ts。`,
        })),
      ],
    },
  },
  {
    // canvas 描画のために生の HTMLImageElement を ref で掴む必要があるファイル。
    // data 配下の画像を DB のパス（appimg:///）で読み、canvas へ描き込む経路に限る。
    // 表示するだけの画像は next/image を使うこと（ここへ足さない）。
    // 例外は判断基準ではなく対象の名指しで管理する。増やすときはこの files に足す。
    files: [
      "src/components/exams/07-score-at-once/ScoringIndividual/AnswerIndividualView.tsx",
      "src/components/exams/07-score-at-once/ScoringMain/CroppedAnswerImage.tsx",
    ],
    rules: {
      "@next/next/no-img-element": "off",
    },
  },
  {
    // ライブラリの型を宣言マージで拡張するファイル。interface の型パラメータは
    // 元の宣言と名前まで揃える必要があり、本文で使わなくても改名・削除できない
    // （`_TData` にするとマージが成立しなくなるが TS はエラーを出さず、拡張対象が
    // 暗黙の any に落ちて型検査だけが静かに消える）。ルール側に型パラメータを
    // 除く手段が無いためファイル単位で切る。
    // 例外は判断基準ではなく対象の名指しで管理する。増やすときはこの files に足す。
    files: ["src/types/tanstackTable.d.ts"],
    rules: {
      "@typescript-eslint/no-unused-vars": "off",
    },
  },
]
