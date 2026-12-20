/**
 * 全画面スクリーンショット自動撮影
 *
 * 前提:
 *   1. npm run screenshot:setup で撮影用DBに種を蒔いてある
 *   2. electron-src がビルド済み（main/electron-src/index.js）
 *
 * 実行:
 *   npm run screenshot        # 種まき → 撮影
 *
 * レンダラーは 3000 番ではない（`helpers/rendererPort.ts`）。Next.js dev サーバーは
 * Playwright の `webServer` が立てる。
 *
 * 専用DB (__tests__/screenshots/data/database.db) を使用。既定の data/ には一切触れない。
 *
 * ストーリー:
 *   空の状態からUIを操作しながら段階的にデータを追加。
 *   操作 → 結果 が一致するよう撮影する。
 *
 * **撮れなかったものは最後に一覧で出して落とす。** 掴めなかった一枚を `console.warn`
 * だけで見送ると、出力を見る人には「その画面は無い」のか「撮り損ねた」のか区別が
 * つかない。`captureOptional()` が取りこぼしを数え、最後の一本が 0 でなければ失敗する。
 */

import { expect, test } from "@playwright/test"
import * as fs from "fs"
import * as os from "os"
import * as path from "path"
import type { ElectronApplication, Locator, Page } from "playwright"
import { _electron as electron } from "playwright"

import {
  SCREENSHOT_BASE_URL,
  SCREENSHOT_RENDERER_PORT,
} from "./helpers/rendererPort"
import { SCREENSHOTS_DIR } from "./helpers/screenshotPaths"
import { runSeedCommand } from "./helpers/seedClient"
import { describeSyncAbort } from "./helpers/syncGuard"

// ---------------------------------------------------------------------------
// 定数
// ---------------------------------------------------------------------------
const PROJECT_ROOT = path.resolve(__dirname, "../..")
const MAIN_ELECTRON_DIR = path.join(PROJECT_ROOT, "main/electron-src")
const TEST_DATA_DIR = path.join(__dirname, "data")
const SCREENSHOT_DB = path.join(TEST_DATA_DIR, "database.db")
const IDS_FILE = path.join(TEST_DATA_DIR, "screenshot-ids.json")
const TEMPLATE_PATH = path.join(TEST_DATA_DIR, "asb-template.json")
const BASE_URL = SCREENSHOT_BASE_URL

/**
 * 画面の幅。
 *
 * **この数字が図に写るものを決めている。** 一覧の操作は幅が足りないと「…」へ畳まれ、
 * サイドパネルも狭いと隠れる。軽い気持ちで縮めると、図から操作が消える。
 */
const CAPTURE_WIDTH = 1440
const CAPTURE_HEIGHT = 900

function loadIds(): { userId: string; asbDefId: string } {
  if (!fs.existsSync(IDS_FILE)) {
    throw new Error(
      `${IDS_FILE} が見つかりません。先に npm run screenshot:setup を実行してください。`
    )
  }
  return JSON.parse(fs.readFileSync(IDS_FILE, "utf-8"))
}

/**
 * アプリが実際に開いた DB が撮影用のものであることを確かめる
 *
 * `SCORE_AT_ONCE_DATA_DIR` を渡していても、撮影用 data の設定が共有モードを指していれば、
 * アプリは共有プロファイルの手元の控えを開く。推測せず**起動したアプリ自身に訊く**
 * （同期の設定画面が使う `sync.getConfig` は、起動時に決まった根を返す）。
 * こうしておけばモードに限らず、どんな理由でパスがずれても捕まる。
 */
async function assertOpenedScreenshotDatabase(openedPage: Page) {
  const openedDatabasePath = await openedPage.evaluate(
    async () => (await window.electronAPI.sync.getConfig()).running.databasePath
  )

  if (path.resolve(openedDatabasePath) !== path.resolve(SCREENSHOT_DB)) {
    throw new Error(
      describeSyncAbort(
        `アプリが開いた DB: ${openedDatabasePath}\n` +
          `撮影用の DB:     ${SCREENSHOT_DB}\n` +
          `（モード以外の理由でパスがずれている場合もこの検査に掛かります）`
      )
    )
  }
}

// ---------------------------------------------------------------------------
// 撮れなかったものの記録
// ---------------------------------------------------------------------------

/** 撮れなかった一枚（画像の相対パスと、掴めなかった理由） */
interface MissedCapture {
  relativePath: string
  reason: string
}

const missedCaptures: MissedCapture[] = []

/**
 * 掴み損ねうる一枚を撮る
 *
 * ここで拾った失敗は最後の一本（「撮影の取りこぼし」）が一覧にして落とす。
 * 個々の撮影でいきなり落とすと、以降の画面が1枚も撮れずに終わって、直すための
 * 材料も手に入らない。
 *
 * @param relativePath - 出力の相対パス（取りこぼし一覧に出る名前）
 * @param capture - 掴んで撮るところまで
 */
async function captureOptional(
  relativePath: string,
  capture: () => Promise<void>
): Promise<void> {
  try {
    await capture()
  } catch (e) {
    const reason = (e as Error).message?.split("\n")[0]?.slice(0, 160) ?? ""
    missedCaptures.push({ relativePath, reason })
    console.warn(`  [MISS] ${relativePath}: ${reason}`)
  }
}

// ---------------------------------------------------------------------------
// ヘルパー
// ---------------------------------------------------------------------------

async function waitForReady(page: Page) {
  await page.waitForLoadState("networkidle")
  try {
    await page.waitForSelector(".animate-spin", {
      state: "hidden",
      timeout: 5000,
    })
  } catch {
    // なければOK
  }
  await page.waitForTimeout(800)
}

/**
 * 撮影機の持ち主を指す文字列（ホームディレクトリのパスと OS のユーザー名）
 *
 * 撮った図は公式サイトに貼る。画面にこれが写っていれば、撮った人の名前と
 * フォルダ構成が公開される（実際、同期設定の図に `/Users/<名前>/dev/...` が写っていた）。
 */
const MACHINE_OWNER_MARKERS = [os.homedir(), os.userInfo().username].filter(
  (marker) => marker.length >= 3
)

/**
 * 画面に撮影機の持ち主を指す文字列が無いことを確かめる
 *
 * 見える文字（`innerText`）に加えて入力欄の値も見る。読み取り専用の入力欄に
 * パスを出す画面があり、その値は `innerText` に入らない。
 */
async function assertNoMachineOwnerInfo(page: Page, relativePath: string) {
  const screenTexts = await page.evaluate(() => [
    document.body.innerText,
    ...Array.from(
      document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
        "input, textarea"
      ),
      (field) => field.value
    ),
  ])
  const leakedMarker = MACHINE_OWNER_MARKERS.find((marker) =>
    screenTexts.some((text) => text.includes(marker))
  )
  if (leakedMarker) {
    throw new Error(
      `${relativePath} に撮影機のホームディレクトリかユーザー名が写ります。` +
        `公開する図なので撮りません。表示を差し替えるか、撮る画面を変えてください。`
    )
  }
}

/**
 * 画面のアニメーション（ダイアログのフェードイン等）が終わるのを待つ
 *
 * 待たないと、開きかけで半透明のダイアログの向こうに背景の文字が透けた絵が
 * 撮れる（実際、学級追加のダイアログがそうなっていた）。回り続けるもの
 * （読み込み中の輪など）は終わらないので待たない。
 */
async function waitForAnimationsToSettle(page: Page) {
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter(
          (animation) =>
            animation.effect?.getComputedTiming().iterations !== Infinity
        )
        .map((animation) => animation.finished.catch(() => undefined))
    )
  )
}

async function ss(page: Page, relativePath: string) {
  // 終わらないアニメーションで止まらないよう、待つのは5秒まで
  await Promise.race([
    waitForAnimationsToSettle(page),
    page.waitForTimeout(5000),
  ])
  await assertNoMachineOwnerInfo(page, relativePath)
  const fullPath = path.join(SCREENSHOTS_DIR, relativePath)
  fs.mkdirSync(path.dirname(fullPath), { recursive: true })
  await page.screenshot({ path: fullPath, fullPage: false, type: "png" })
  console.log(`  [OK] ${relativePath}`)
}

async function nav(page: Page, urlPath: string) {
  await page.goto(`${BASE_URL}${urlPath}`)
  await waitForReady(page)
}

/** 一覧の列見出しの popover（並べ替え＋絞り込み）を開く */
async function openColumnFilter(page: Page, columnLabel: string) {
  await page
    .getByRole("columnheader", { name: columnLabel })
    .getByRole("button")
    .first()
    .click()
  await expect(page.getByRole("button", { name: "昇順" })).toBeVisible()
  await page.waitForTimeout(300)
}

/**
 * 07 に入ったときの「採点操作モードを選択」を閉じる
 *
 * この modal は `scoringOperationModeRemembered` が立つまで**入るたびに**出る。
 * 選択を記憶させてから閉じるので、2回目以降の 07 は素の画面になる。
 */
async function chooseScoringMode(page: Page) {
  // 「キーボード」という名のボタンは他に2つある（ヘッダーのショートカット一覧と、
  // 側パネルの操作モード切り替え）。この modal の中に限って掴む
  const modeModal = page.getByRole("dialog")
  await modeModal.getByLabel("この選択を記憶する").click()
  await modeModal.getByRole("button", { name: "キーボード" }).click()
  await expect(page.getByText("採点操作モードを選択")).toBeHidden()
  await page.waitForTimeout(500)
}

/**
 * いったんログアウトして、別のユーザーでログインし直す
 *
 * 撮影用のユーザーはどちらもパスコードが無いので、ログイン画面で名前をクリックすれば入れる。
 *
 * @param userName - ログイン画面に並ぶ名前（山田 太郎・大槻 里美）
 */
async function switchUser(userName: string) {
  await clickWhenReady(page.getByRole("button", { name: "ログアウト" }))
  await page.waitForURL(`${BASE_URL}/login`, { timeout: 15_000 })
  await waitForReady(page)
  await page.getByText(userName).first().click({ timeout: 10_000 })
  await page.waitForURL(`${BASE_URL}/exams`, { timeout: 30_000 })
  await waitForReady(page)
}

/**
 * 07 の一覧表示で全ての答案を出す
 *
 * 表示の絞り込みは初期値が「未採点だけ」で、種データは全て採点済みなので、
 * **何もしないと答案が1枚も並ばない**（実際、前の spec は絞り込みのボタンを
 * 1つも押せておらず、空のグリッドを撮っていた）。
 *
 * 絞り込みのボタンは「採点」節の同名ボタンと文言が重なるので、名前ではなく
 * 割り当てられたキー（Alt＋採点キー）で切り替える。押した結果を目で確かめないと
 * 同じ失敗を繰り返すので、並んだマスの数を数えてから戻る。マスは
 * `data-answer-id` を持っており、この画面で唯一の安定した目印になる
 * （模範解答も1マス数えるので、2つ以上あれば答案が並んでいる）。
 */
async function showAllScoredAnswers(page: Page) {
  for (const filterKey of ["e", "f", "j", "o", "p", "u"]) {
    await page.keyboard.press(`Alt+${filterKey}`)
    await page.waitForTimeout(150)
  }
  const answerCells = page.locator("[data-answer-id]")
  await expect
    .poll(() => answerCells.count(), { timeout: 15_000 })
    .toBeGreaterThan(1)
  await page.waitForTimeout(800)
}

/**
 * 「いま使っているデータの置き場」欄の表示を、配布版で見える形の見本パスへ置き換える
 *
 * この欄は起動時に決まった DB と画像の置き場の実パスを出す（上が DB、下が画像。
 * `SyncSettingsTab.tsx`）。撮影ではそれが撮影機のリポジトリ配下（ホームディレクトリの
 * 下）になり、撮影機の持ち主が写る。配布版（Windows）のローカルモードの置き場は
 * 実行ファイルの隣の `data`（`electron-src/lib/dataManager.ts`）で、DB はその中、
 * 画像の根は `data` そのものなので、その形の見本を見せる。**画面の表示だけ**を
 * 書き換え、設定には触れない。
 */
async function showExampleStoragePaths(page: Page) {
  // 見出しの直後の2つの入力欄。読み取り専用の入力欄はクライアントIDにもあるので、
  // 見出しから辿って取り違えないようにする
  const heading = page.getByText("いま使っているデータの置き場", {
    exact: true,
  })
  const examplePaths = ["C:\\一括採点\\data\\database.db", "C:\\一括採点\\data"]
  for (const [index, examplePath] of examplePaths.entries()) {
    const field = heading.locator(
      `xpath=following-sibling::input[${index + 1}]`
    )
    await expect(field).toBeVisible()
    await field.evaluate((input: HTMLInputElement, value) => {
      input.value = value
    }, examplePath)
  }
}

/** 押せる状態になってから押す（描き直しの途中を掴まない） */
async function clickWhenReady(target: Locator) {
  await expect(target).toBeVisible({ timeout: 15_000 })
  await target.click()
}

// ---------------------------------------------------------------------------
// テスト
// ---------------------------------------------------------------------------

let electronApp: ElectronApplication
let page: Page
let IDS: ReturnType<typeof loadIds>

// テスト間でIDを共有するための状態
let studentIds: string[] = []
let classAId = ""
let classBId = ""
let subtotalGroupId = ""
let subtotalIds: string[] = []
let examId = ""
/** 画面の操作だけで作る試験（模範解答・採点領域・答案を画面から入れる） */
let regularExamId = ""
/** 画面から取り込ませるファイル（`buildUploadFiles`） */
let uploadFiles = { masterAnswerPngPath: "", answerSheetsPdfPath: "" }
let gradeId = ""
let courseworkId = ""
/** ASB が書き出した解答用紙の PNG（試験のマスター画像の元になる） */
let asbMasterPngPath = ""

/**
 * 撮影する画面の大きさを決める
 *
 * **`page.setViewportSize()` は使わない。** あれは CDP の
 * `Emulation.setDeviceMetricsOverride` を **`deviceScaleFactor: 1` で**送るので、
 * Retina の画面で撮っても画像は必ず1倍で焼き上がる（実測: 1440×900）。Electron では
 * その 1 を差し替える口が無く（ブラウザコンテキスト生成時の設定で、
 * `electronApp.context()` へは渡せない）、**別のCDPセッションから上書きしても
 * 効かない**ことも実測で確かめた。
 *
 * 代わりにウインドウの中身の大きさを Electron 側で決める。上書きが一切無くなるので、
 * 画素の倍率は画面のもの（この開発機の Retina なら2倍）がそのまま乗る。
 * **CSS ピクセル数はここで決めた通りに固定される**ので、何が写るかは倍率に依らない。
 *
 * 引き換えに、ウインドウがこの大きさになれない画面（小さいディスプレイ）では
 * レイアウトが変わってしまう。黙って別の絵を撮らないよう、実際の大きさを確かめる。
 */
async function setCaptureViewport(width: number, height: number) {
  const browserWindow = await electronApp.browserWindow(page)
  await browserWindow.evaluate(
    (electronWindow, size) => {
      electronWindow.setContentSize(size.width, size.height)
    },
    { width, height }
  )
  await page.waitForTimeout(500)

  const actualSize = await page.evaluate(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
  }))
  if (actualSize.width !== width || actualSize.height !== height) {
    throw new Error(
      `ウインドウを ${width}×${height} にできませんでした` +
        `（実際: ${actualSize.width}×${actualSize.height}）。` +
        `この大きさが図に写るものを決めているので、狭い画面では撮らない。`
    )
  }
}

test.beforeAll(async () => {
  IDS = loadIds()
  console.log("=== Screenshot Test ===")
  console.log(`ASB: ${IDS.asbDefId}\n`)

  if (!fs.existsSync(SCREENSHOT_DB)) {
    throw new Error(
      "専用DB が見つかりません。先に npm run screenshot:setup を実行してください。"
    )
  }
  // 前回の setup が途中で落ちると 0 バイトの DB と古い ID が残る。撮影の土台なので
  // 「空の DB でログイン画面ばかり撮れた」で終わらせず、ここで落とす
  runSeedCommand("assertSeedLoaded", [IDS.userId])

  electronApp = await electron.launch({
    args: [path.join(MAIN_ELECTRON_DIR, "index.js")],
    cwd: PROJECT_ROOT,
    env: {
      ...process.env,
      NODE_ENV: "development",
      SCORE_AT_ONCE_DATA_DIR: TEST_DATA_DIR,
      // 開発用サーバーの 3000 番ではなく、撮影用に立てたサーバーを読ませる
      SCORE_AT_ONCE_RENDERER_PORT: String(SCREENSHOT_RENDERER_PORT),
    },
    timeout: 60000,
  })

  page = await electronApp.firstWindow({ timeout: 60000 })
  await page.waitForLoadState("domcontentloaded")
  await assertOpenedScreenshotDatabase(page)
  // 取り込み前の答案を抱えた画面は beforeunload で離脱を止める。撮影は画面を
  // 渡り歩くので、止められると次の page.goto が進まない。離脱は常に通す
  await electronApp.evaluate(({ BrowserWindow }) => {
    for (const browserWindow of BrowserWindow.getAllWindows()) {
      browserWindow.webContents.on("will-prevent-unload", (event) =>
        event.preventDefault()
      )
    }
  })
  // Next.js の開発用の表示（左下の「Issues」「Insight」の札）を消す。`devIndicators: false`
  // （next.config.ts）でも Next.js 16.4 ではこの札が残り、左下の「ログアウト」に被さって
  // クリックを横取りする。図にも写るので、ページを読むたびに CSS で消す。
  // 札は `nextjs-portal` 要素（中身は shadow DOM）なので、外からはその要素ごと消す
  await electronApp.evaluate(({ BrowserWindow }) => {
    const hideDevOverlay = "nextjs-portal { display: none !important; }"
    for (const browserWindow of BrowserWindow.getAllWindows()) {
      browserWindow.webContents.on("dom-ready", () => {
        void browserWindow.webContents.insertCSS(hideDevOverlay)
      })
      void browserWindow.webContents.insertCSS(hideDevOverlay)
    }
  })
  await setCaptureViewport(CAPTURE_WIDTH, CAPTURE_HEIGHT)
  await page.waitForLoadState("domcontentloaded", { timeout: 30000 })
  await page.waitForTimeout(3000)

  // ログイン。失敗したまま進むと以降の画面が全部ログイン画面になり、
  // 「撮れていないのに緑」で終わるので握り潰さない
  await page.goto(`${BASE_URL}/login`)
  await waitForReady(page)
  await page.getByText("山田 太郎").first().click({ timeout: 10000 })
  await page.waitForURL(`${BASE_URL}/exams`, { timeout: 30000 })
  await waitForReady(page)
  console.log("Logged in\n")
})

test.afterAll(async () => {
  if (electronApp) await electronApp.close()
})

// ===========================
// 第1章: 初期設定
// ===========================

test.describe.serial("第1章: 初期設定", () => {
  test("1-1 ログイン画面", async () => {
    // ログインしたまま /login を開くと、サイドバーにログイン中の利用者と
    // 「ログアウト」が出た絵になる。いったんログアウトしてから撮り、入り直す
    await clickWhenReady(page.getByRole("button", { name: "ログアウト" }))
    await page.waitForURL(`${BASE_URL}/login`, { timeout: 15_000 })
    await waitForReady(page)
    // 「ログアウトしました」の通知が消えてから撮る（ログイン画面の図に要らない）
    await expect(page.getByText("ログアウトしました")).toBeHidden({
      timeout: 15_000,
    })
    await ss(page, "ch1-setup/01-login.png")

    await page.getByText("山田 太郎").first().click()
    await page.waitForURL(`${BASE_URL}/exams`, { timeout: 30_000 })
    await waitForReady(page)
  })

  test("1-2 生徒管理", async () => {
    // (A) 空の生徒一覧
    await nav(page, "/students")
    await ss(page, "ch1-setup/02-student-list-empty.png")

    // (B) 表計算からの貼り付けで一括追加するダイアログ（セルにデータ入力）
    await captureOptional(
      "ch1-setup/03-student-spreadsheet-import.png",
      async () => {
        await clickWhenReady(
          page.getByRole("button", { name: "Excel 貼付一括追加" })
        )
        const importDialog = page.getByRole("dialog", {
          name: "生徒データの取り込み",
        })
        await expect(importDialog).toBeVisible()

        // 入力欄に id も aria-label も無いので、行と列の位置で掴む
        const firstRowInputs = importDialog
          .locator("tbody tr")
          .first()
          .locator("input")
        const firstRowValues = [
          "S001",
          "佐藤",
          "翔太",
          "サトウ",
          "ショウタ",
          "2025",
        ]
        for (const [columnIndex, cellValue] of firstRowValues.entries()) {
          await firstRowInputs.nth(columnIndex).fill(cellValue)
        }
        await page.waitForTimeout(300)
        await ss(page, "ch1-setup/03-student-spreadsheet-import.png")
        await page.keyboard.press("Escape")
        await page.waitForTimeout(300)
      }
    )

    // (C) 生徒追加ダイアログ
    await captureOptional("ch1-setup/04-add-student-dialog.png", async () => {
      await clickWhenReady(page.getByRole("button", { name: "生徒追加" }))
      await expect(
        page.getByRole("dialog", { name: "新しい生徒を追加" })
      ).toBeVisible()
      const studentFields: [string, string][] = [
        ["学籍番号", "S001"],
        ["姓", "佐藤"],
        ["名", "翔太"],
        ["姓カナ", "サトウ"],
        ["名カナ", "ショウタ"],
      ]
      for (const [fieldLabel, fieldValue] of studentFields) {
        await page.getByLabel(fieldLabel, { exact: true }).fill(fieldValue)
      }
      await page.waitForTimeout(200)
      await ss(page, "ch1-setup/04-add-student-dialog.png")
      await page.keyboard.press("Escape")
      await page.waitForTimeout(300)
    })

    // (D) DB直接操作で40名追加 → 一覧を撮り直す
    studentIds = runSeedCommand("seedStudents", [])
    await nav(page, "/students")
    await ss(page, "ch1-setup/05-student-list.png")
  })

  test("1-3 学級管理", async () => {
    // (A) 空の学級一覧
    await nav(page, "/classrooms")
    await ss(page, "ch1-setup/06-classroom-list-empty.png")

    // (B) 学級追加ダイアログ（入力あり）
    await captureOptional("ch1-setup/07-add-classroom-dialog.png", async () => {
      await clickWhenReady(page.getByRole("button", { name: "学級追加" }))
      await expect(page.getByRole("dialog")).toBeVisible()
      // 一覧にも「学級名で検索」の欄があり、ラベルの部分一致で隠れた方を掴む。
      // ダイアログの中に限り、完全一致で掴む
      const addDialog = page.getByRole("dialog")
      await addDialog.getByLabel("学級名", { exact: true }).fill("2年A組")
      await addDialog.getByLabel("学年", { exact: true }).fill("2")
      await ss(page, "ch1-setup/07-add-classroom-dialog.png")
      await page.keyboard.press("Escape")
      await page.waitForTimeout(300)
    })

    // (C) DB直接操作で2クラス作成
    const classroomResult = runSeedCommand("seedClasses", [studentIds])
    classAId = classroomResult.classAId
    classBId = classroomResult.classBId

    // (D) 作成後の学級一覧
    await nav(page, "/classrooms")
    await ss(page, "ch1-setup/08-classroom-list.png")

    // (E) UIで2年C組を追加（生徒の居ない学級）。UI 経由なので監査ログにも残る
    await captureOptional("ch1-setup/09-classroom-empty.png", async () => {
      await clickWhenReady(page.getByRole("button", { name: "学級追加" }))
      const classroomDialog = page.getByRole("dialog")
      await expect(classroomDialog).toBeVisible()
      await classroomDialog.getByLabel("学級名", { exact: true }).fill("2年C組")
      await classroomDialog.getByLabel("学年", { exact: true }).fill("2")
      await clickWhenReady(
        classroomDialog.getByRole("button", { name: "保存" })
      )
      await expect(classroomDialog).toBeHidden({ timeout: 15_000 })

      await nav(
        page,
        `/classrooms/${runSeedCommand("findClassroomId", ["2年C組"])}`
      )
      await ss(page, "ch1-setup/09-classroom-empty.png")
    })

    // (E') Excel から学籍番号を貼り付けて一括追加するダイアログ。貼り付けた
    //      ところまでを撮って閉じる（C組は以降の図に使わないので、所属は増やさない）
    await captureOptional(
      "ch1-setup/15-classroom-excel-paste.png",
      async () => {
        await clickWhenReady(
          page.getByRole("button", { name: "Excel 貼付で在籍を登録" })
        )
        const importDialog = page.getByRole("dialog", {
          name: /の在籍の一括登録/,
        })
        await expect(importDialog).toBeVisible()
        const pastedRows = [
          "S021\t1\t2025/4/1\t",
          "S022\t2\t2025/4/1\t",
          "S023\t3\t2025/4/1\t",
        ].join("\n")
        await importDialog
          .locator("table")
          .first()
          .evaluate((table, text) => {
            const clipboard = new DataTransfer()
            clipboard.setData("text/plain", text)
            table.dispatchEvent(
              new ClipboardEvent("paste", {
                clipboardData: clipboard,
                bubbles: true,
                cancelable: true,
              })
            )
          }, pastedRows)
        await expect(
          importDialog.getByRole("button", { name: "3名の在籍を登録" })
        ).toBeEnabled()
        await ss(page, "ch1-setup/15-classroom-excel-paste.png")
        await page.keyboard.press("Escape")
        await expect(importDialog).toBeHidden()
      }
    )

    // (F) 2年A組の詳細（生徒が20名いる）
    await nav(page, `/classrooms/${classAId}`)
    await ss(page, "ch1-setup/10-classroom-with-students.png")
  })

  test("1-4 小計グループ管理", async () => {
    // (A) 空の小計グループ一覧
    await nav(page, "/subtotal-groups")
    await ss(page, "ch1-setup/11-subtotal-groups-empty.png")

    // (B) 新規作成ダイアログ（グループ名 + 項目を入力した状態）
    await captureOptional(
      "ch1-setup/12-add-subtotal-group-dialog.png",
      async () => {
        await clickWhenReady(
          page.getByRole("button", { name: "最初のグループを作成" }).first()
        )
        const subtotalDialog = page.getByRole("dialog")
        await expect(subtotalDialog).toBeVisible()
        // ラベルは「グループ名 *」。一覧の検索欄と取り違えないよう、ダイアログの中で掴む
        await subtotalDialog.getByLabel("グループ名").fill("観点別評価")

        const subtotalNames = [
          "知識・技能",
          "思考・判断・表現",
          "主体的に学習に取り組む態度",
        ]
        for (const [nameIndex, subtotalName] of subtotalNames.entries()) {
          await clickWhenReady(
            subtotalDialog
              .getByRole("button")
              .filter({ hasText: /項目を追加/ })
              .first()
          )
          await subtotalDialog
            .locator('input[placeholder="小計項目名"]')
            .nth(nameIndex)
            .fill(subtotalName)
        }

        // 最後に打った欄は末尾まで流れて頭が切れる。入力を外し、どの欄も頭から見せる
        await subtotalDialog
          .locator('input[placeholder="小計項目名"]')
          .evaluateAll((inputs) => {
            for (const input of inputs) {
              ;(input as HTMLInputElement).blur()
              input.scrollLeft = 0
            }
          })
        await page.waitForTimeout(300)
        await ss(page, "ch1-setup/12-add-subtotal-group-dialog.png")
        await page.keyboard.press("Escape")
        await page.waitForTimeout(300)
      }
    )

    // (C) DB直接操作で小計グループ + タグを追加
    const subtotalResult = runSeedCommand("seedSubtotalAndTag", [])
    subtotalGroupId = subtotalResult.subtotalGroupId
    subtotalIds = subtotalResult.subtotalIds

    // (D) 作成後の一覧
    await nav(page, "/subtotal-groups")
    await ss(page, "ch1-setup/13-subtotal-groups.png")
  })

  test("1-5 タグ管理", async () => {
    await nav(page, "/tags")
    await ss(page, "ch1-setup/14-tags.png")
  })
})

// ===========================
// 第2章: 試験準備
// ===========================

test.describe.serial("第2章: 試験準備", () => {
  test("2-1 解答用紙ビルダー", async () => {
    // 一覧
    await nav(page, "/answer-sheet-builder")
    await ss(page, "ch2-exam-prep/01-asb-list.png")

    // 概要（名前・使用日・タグと、段の進み具合）
    await nav(page, `/answer-sheet-builder/${IDS.asbDefId}`)
    await ss(page, "ch2-exam-prep/02-asb-overview.png")

    // 編集画面。タブは**編集画面にしかない**（概要ページには無い）
    await nav(page, `/answer-sheet-builder/${IDS.asbDefId}/01-edit`)
    await page.waitForTimeout(2000)
    await ss(page, "ch2-exam-prep/03-asb-edit-questions.png")

    const editorTabs: [string, string][] = [
      ["用紙設定", "ch2-exam-prep/04-asb-edit-paper.png"],
      ["罫線", "ch2-exam-prep/05-asb-edit-lines.png"],
      ["ヘッダー", "ch2-exam-prep/06-asb-edit-header.png"],
      ["OMR", "ch2-exam-prep/07-asb-edit-omr.png"],
    ]
    for (const [tabName, relativePath] of editorTabs) {
      await captureOptional(relativePath, async () => {
        await clickWhenReady(page.getByRole("tab", { name: tabName }))
        await page.waitForTimeout(600)
        await ss(page, relativePath)
      })
    }
  })

  test("2-2 解答用紙の書き出し（マスター画像を作る）", async () => {
    await nav(page, `/answer-sheet-builder/${IDS.asbDefId}/02-export`)

    // 保存先ダイアログはネイティブなので、撮影用の置き場を返すよう差し替える
    const tempMasterDir = path.join(TEST_DATA_DIR, "temp-master")
    fs.rmSync(tempMasterDir, { recursive: true, force: true })
    fs.mkdirSync(tempMasterDir, { recursive: true })
    const tempMasterPath = path.join(tempMasterDir, "master-page-1.png")

    await captureOptional("ch2-exam-prep/08-asb-export.png", async () => {
      await electronApp.evaluate(({ ipcMain }, outputPath) => {
        ipcMain.removeHandler("asb:select-save-path")
        ipcMain.handle("asb:select-save-path", async () => {
          return { success: true, canceled: false, filePath: outputPath }
        })
      }, tempMasterPath)

      // DPI 欄はラベルと結ばれていないので、この画面で唯一の数値入力として掴む
      await page.getByRole("spinbutton").fill("200")
      await page.waitForTimeout(300)
      await ss(page, "ch2-exam-prep/08-asb-export.png")

      await clickWhenReady(page.getByRole("button", { name: "PNG出力" }))
      // ラスタライズは重い。秒数ではなく「出来た」と言われるまで待つ
      await expect(page.getByText(/PNGを出力しました/).first()).toBeVisible({
        timeout: 120_000,
      })
    })

    // 出来上がったファイルを控える。ページ数や「模範解答を別ファイルにする」設定で
    // 名前が変わる（複数ページなら `-1` `-2`、模範解答は `_模範解答`）ので、
    // 名前を決め打ちせず**実際に出来たもの**から解答用紙の1枚目を拾う
    const exportedPngs = fs.existsSync(tempMasterDir)
      ? fs
          .readdirSync(tempMasterDir)
          .filter(
            (fileName) =>
              fileName.endsWith(".png") && !fileName.includes("模範解答")
          )
          .sort()
      : []
    if (exportedPngs.length === 0) {
      // ここが空だと以降の答案が「白紙に浮いた手書き」になる。黙って進めない
      missedCaptures.push({
        relativePath: "（ASB の PNG 書き出し）",
        reason: `${tempMasterDir} に解答用紙の PNG が出来ませんでした`,
      })
    } else {
      asbMasterPngPath = path.join(tempMasterDir, exportedPngs[0])
      console.log(`  [OK] ASB PNG 書き出し → ${exportedPngs[0]}`)
    }
  })

  test("2-3 試験作成", async () => {
    // (A) 空の試験一覧
    await nav(page, "/exams")
    await ss(page, "ch2-exam-prep/09-exam-list-empty.png")

    // (B) 新規作成（段階66 でダイアログは無くなった。押すと既定値の1件が
    //     できて概要ページへ移り、名前・試験日・説明・タグをその場で入れる）
    await captureOptional(
      "ch2-exam-prep/10-new-exam-overview.png",
      async () => {
        await clickWhenReady(page.getByRole("button", { name: "新規作成" }))
        await page.waitForURL(/\/exams\/[0-9a-f-]{36}$/, { timeout: 15_000 })
        // この試験は以降、模範解答・採点領域・答案を画面から入れる「通常の手順」の
        // 図に使う（2-9, 3-1b）。採点付きの試験（第２回定期テスト）とは別の名前にする
        regularExamId = page.url().split("/").pop() ?? ""

        await page.getByLabel("試験名").fill("第１回確認テスト 中２数学")
        await page.getByLabel("試験日").fill("2025-06-20")
        await page.getByLabel("説明").fill("式の計算・連立方程式")
        await page.waitForTimeout(500)
        await ss(page, "ch2-exam-prep/10-new-exam-overview.png")
      }
    )

    // (C) タグは popover の中で編集する（段階64 で場所が変わった）
    await captureOptional("ch2-exam-prep/11-exam-tag-editor.png", async () => {
      await clickWhenReady(page.getByLabel("タグを編集"))
      const tagInput = page.getByPlaceholder("タグを付ける...")
      await expect(tagInput).toBeVisible()
      await tagInput.fill("数学")
      await page.waitForTimeout(500)
      await ss(page, "ch2-exam-prep/11-exam-tag-editor.png")
      await page.keyboard.press("Enter")
      await page.waitForTimeout(800)
      await page.keyboard.press("Escape")
    })

    // (D) DB直接操作で試験 + 採点領域 + 答案 + 採点結果を追加
    examId = runSeedCommand("seedExamWithScoring", [
      IDS.userId,
      studentIds,
      classAId,
      classBId,
      subtotalGroupId,
      subtotalIds,
      TEMPLATE_PATH,
    ])

    // ASBで書き出したマスター画像を試験ディレクトリへ移し、答案画像を作り直す。
    // これをしないと答案は白紙に手書きが浮いただけの絵になり、罫線も枠も写らない
    if (asbMasterPngPath && fs.existsSync(asbMasterPngPath)) {
      const masterDir = path.join(
        TEST_DATA_DIR,
        "exams",
        examId,
        "master-images"
      )
      fs.mkdirSync(masterDir, { recursive: true })
      fs.copyFileSync(
        asbMasterPngPath,
        path.join(masterDir, "master-page-1.png")
      )
      runSeedCommand("regenerateAnswerImages", [
        examId,
        studentIds,
        TEMPLATE_PATH,
        masterDir,
      ])
      console.log("  [OK] ASB PNG → マスター画像 + 答案画像を再生成")
    }

    // 画面から取り込ませるファイル（模範解答の PNG と、A組20名分の答案 PDF）
    uploadFiles = runSeedCommand("buildUploadFiles", [
      examId,
      studentIds.slice(0, 20),
    ])

    // (E) 2人目の採点者を入れる。協調採点の画面（3の採点担当・8の裁定）は
    //     参加者が1人だと構造的に写らない
    const secondGrader = runSeedCommand("seedSecondGrader", [
      examId,
      IDS.userId,
      TEMPLATE_PATH,
    ])
    console.log(`  [SEED] 食い違い ${secondGrader.conflictCellCount} マス`)

    // (F) 試験詳細
    await nav(page, `/exams/${examId}`)
    await ss(page, "ch2-exam-prep/12-exam-detail.png")
  })

  test("2-4 模範解答アップロード（ASBから変換済み）", async () => {
    await nav(page, `/exams/${examId}/01-upload`)
    await ss(page, "ch2-exam-prep/13-master-upload.png")
  })

  test("2-5 領域作成（ASBから自動生成済み）", async () => {
    await nav(page, `/exams/${examId}/02-template`)
    await page.waitForTimeout(1500)

    // ヘルプポップアップを閉じる
    await captureOptional("（02-template のヘルプを閉じる）", async () => {
      await clickWhenReady(page.getByLabel("ヘルプを閉じる").first())
      await page.waitForTimeout(300)
    })

    // 用紙全体が入るまでズームアウトする（既定は原寸で、枠が数個しか写らない）
    await captureOptional("（02-template のズームアウト）", async () => {
      const imageContainer = page.locator(".cursor-crosshair").first()
      await expect(imageContainer).toBeVisible({ timeout: 10_000 })
      await imageContainer.evaluate((element: HTMLElement) => {
        element.setAttribute("tabindex", "-1")
        element.focus()
      })
      await page.waitForTimeout(200)
      for (let i = 0; i < 8; i++) {
        await page.keyboard.down("Control")
        await page.keyboard.press("Minus")
        await page.keyboard.up("Control")
        await page.waitForTimeout(100)
      }
      await page.waitForTimeout(500)
    })

    await ss(page, "ch2-exam-prep/14-scoring-regions.png")
  })

  test("2-6 領域設定", async () => {
    await nav(page, `/exams/${examId}/03-region-info`)
    await ss(page, "ch2-exam-prep/15-region-info.png")

    // 表は常時インライン編集で、ダブルクリックで編集に入る仕組みは無い。
    // ラベル欄に触れると行が選ばれ、左ペインの該当枠が色づく
    await captureOptional(
      "ch2-exam-prep/16-region-info-editing.png",
      async () => {
        const labelInput = page.locator('input[data-field="label"]').first()
        await expect(labelInput).toBeVisible({ timeout: 10_000 })
        await labelInput.click()
        await page.waitForTimeout(600)
        await ss(page, "ch2-exam-prep/16-region-info-editing.png")
      }
    )

    // 採点担当の対応表。参加者が2人以上のときだけ現れるタブ
    await captureOptional(
      "ch2-exam-prep/17-grader-assignment.png",
      async () => {
        await clickWhenReady(page.getByRole("tab", { name: "採点担当" }))
        await expect(page.getByText("設問ごとの採点担当")).toBeVisible()
        await page.waitForTimeout(800)
        await ss(page, "ch2-exam-prep/17-grader-assignment.png")
      }
    )
  })

  test("2-7 小計点設定（試験ごとの設問-小計マッピング）", async () => {
    await nav(page, `/exams/${examId}/04-question-group`)
    await page.waitForTimeout(1000)
    await ss(page, "ch2-exam-prep/18-subtotal-matrix.png")
  })

  test("2-9 通常の手順（模範解答と採点領域を画面から入れる）", async () => {
    // 試験一覧（第１回確認テストと第２回定期テストが並ぶ）
    await nav(page, "/exams")
    await ss(page, "ch2-exam-prep/20-exam-list.png")

    // 絞り込みと並べ替えは列見出しの popover に入っている（段階64）
    await captureOptional(
      "ch2-exam-prep/21-exam-list-column-filter.png",
      async () => {
        await openColumnFilter(page, "名前")
        await ss(page, "ch2-exam-prep/21-exam-list-column-filter.png")
        await page.keyboard.press("Escape")
        await page.waitForTimeout(300)
      }
    )

    // (A) 模範解答: 空の取り込み画面 → PNG を取り込んだ後
    await nav(page, `/exams/${regularExamId}/01-upload`)
    await ss(page, "ch2-exam-prep/22-regular-upload-empty.png")
    await captureOptional(
      "ch2-exam-prep/24-regular-master-uploaded.png",
      async () => {
        // 見えない input が2つ以上ある（ページごとの差し替え用）。取り込み枠の
        // ものが DOM の先頭に来る
        await page
          .locator('input[type="file"]')
          .first()
          .setInputFiles(uploadFiles.masterAnswerPngPath)
        await expect(
          page.getByText(/枚の模範解答をアップロードしました/).first()
        ).toBeVisible({ timeout: 60_000 })
        await expect(page.getByText(/模範解答 \(1ページ\)/)).toBeVisible()
        await page.waitForTimeout(800)
        await ss(page, "ch2-exam-prep/24-regular-master-uploaded.png")
      }
    )

    // (B) 採点領域: 何も無い状態 → ドラッグで氏名欄と設問を囲んだ後
    const { nameBox, questionBoxes } = runSeedCommand("sheetBoxesForDrawing", [
      TEMPLATE_PATH,
    ])
    await nav(page, `/exams/${regularExamId}/02-template`)
    await captureOptional(
      "ch2-exam-prep/23-regular-template-empty.png",
      async () => {
        // 右上の「操作:」はズームの説明。領域の作り方とは関係が無く、絵の上に
        // 被さるので閉じる
        await clickWhenReady(page.getByLabel("ヘルプを閉じる"))
        // 自動検出は検出枠へ吸い付き、枠のクリックでも領域を作る。狙った矩形を
        // 描くため手動指定にする
        await clickWhenReady(page.getByRole("tab", { name: "手動指定" }))
        await expect(page.getByText("領域を作成してください")).toBeVisible()
        // 初めは用紙の実寸（100%）で、画面からはみ出す。はみ出した所には描けない
        // ので、用紙全体が収まるまで縮める。キーの Ctrl+− は描画面の中に
        // フォーカスがあるときしか効かないので、Ctrl+ホイールで縮める
        const sheetArea = page.locator(".cursor-crosshair").first()
        const initialBox = await sheetArea.boundingBox()
        if (!initialBox) throw new Error("採点領域の描画面が見つかりません")
        await page.mouse.move(initialBox.x + 200, initialBox.y + 200)
        for (let zoomStep = 0; zoomStep < 15; zoomStep++) {
          const sheetBox = await sheetArea.boundingBox()
          if (sheetBox && sheetBox.y + sheetBox.height <= CAPTURE_HEIGHT - 20) {
            break
          }
          await page.keyboard.down("Control")
          await page.mouse.wheel(0, 20)
          await page.keyboard.up("Control")
          await page.waitForTimeout(250)
        }
        await ss(page, "ch2-exam-prep/23-regular-template-empty.png")
      }
    )
    // 自動検出の検出枠（青い点線）。枠に吸い付かないよう、撮ったら手動指定へ戻して描く
    await captureOptional(
      "ch2-exam-prep/29-regular-template-auto-detect.png",
      async () => {
        await clickWhenReady(page.getByRole("tab", { name: "自動検出" }))
        await expect(page.getByText(/検出枠: [1-9]\d*個/)).toBeVisible({
          timeout: 60_000,
        })
        await page.waitForTimeout(800)
        await ss(page, "ch2-exam-prep/29-regular-template-auto-detect.png")
        await clickWhenReady(page.getByRole("tab", { name: "手動指定" }))
        await expect(page.getByText("領域を作成してください")).toBeVisible()
      }
    )
    await captureOptional(
      "ch2-exam-prep/25-regular-regions-drawn.png",
      async () => {
        // 画像は描画面の左上に、style の width/height の大きさで敷かれている。
        // 描画面には最小の大きさ（400×300）があり、縮めると画像より大きくなるので、
        // 位置は描画面の枠ではなく画像の大きさから割り出す
        const sheetArea = page.locator(".cursor-crosshair").first()
        const areaBox = await sheetArea.boundingBox()
        if (!areaBox) throw new Error("採点領域の描画面が見つかりません")
        const imageSize = await sheetArea.evaluate((element: HTMLElement) => ({
          width: parseFloat(element.style.width),
          height: parseFloat(element.style.height),
        }))
        const sheetBox = { x: areaBox.x, y: areaBox.y, ...imageSize }
        const drawBox = async (box: {
          x: number
          y: number
          width: number
          height: number
        }) => {
          await page.mouse.move(
            sheetBox.x + box.x * sheetBox.width,
            sheetBox.y + box.y * sheetBox.height
          )
          await page.mouse.down()
          await page.waitForTimeout(100)
          await page.mouse.move(
            sheetBox.x + (box.x + box.width) * sheetBox.width,
            sheetBox.y + (box.y + box.height) * sheetBox.height,
            { steps: 12 }
          )
          await page.mouse.up()
          await page.waitForTimeout(600)
        }
        for (const box of [nameBox, ...questionBoxes]) await drawBox(box)
        await expect(
          page.getByText(`領域一覧 (${questionBoxes.length + 1})`)
        ).toBeVisible({ timeout: 15_000 })
        await ss(page, "ch2-exam-prep/25-regular-regions-drawn.png")
      }
    )

    // (C) 領域設定: 氏名欄を囲んだ1つ目の種類を「氏名」にする。答案の取り込みで
    //     「氏名欄のみ」の照合が使えるようになる
    await nav(page, `/exams/${regularExamId}/03-region-info`)
    await captureOptional(
      "ch2-exam-prep/26-regular-region-type-name.png",
      async () => {
        // react-aria の Select の開くボタンは role="button"（Radix では combobox だった）
        await clickWhenReady(
          page.locator('[data-slot="select-trigger"]').first()
        )
        await clickWhenReady(page.getByRole("option", { name: "氏名" }))
        await page.waitForTimeout(800)
        await ss(page, "ch2-exam-prep/26-regular-region-type-name.png")
      }
    )

    // (D) 受験生徒: 学級単位で登録するダイアログ → 学級の対応付け
    await nav(page, `/exams/${regularExamId}/05-students`)
    await captureOptional(
      "ch2-exam-prep/27-regular-add-students.png",
      async () => {
        await clickWhenReady(page.getByRole("button", { name: "生徒を登録" }))
        const addDialog = page.getByRole("dialog", { name: "受験生徒の登録" })
        await expect(addDialog).toBeVisible()
        await addDialog.getByLabel("2年A組").check()
        await ss(page, "ch2-exam-prep/27-regular-add-students.png")
        await clickWhenReady(
          addDialog.getByRole("button", { name: /選択した学級の生徒を登録/ })
        )
        await page.waitForTimeout(800)
        await clickWhenReady(addDialog.getByRole("button", { name: "閉じる" }))
        await expect(addDialog).toBeHidden()
      }
    )
    await captureOptional(
      "ch2-exam-prep/28-regular-exam-classrooms.png",
      async () => {
        await clickWhenReady(page.getByRole("tab", { name: "学級の対応付け" }))
        await page.waitForTimeout(800)
        await ss(page, "ch2-exam-prep/28-regular-exam-classrooms.png")
      }
    )
    // 受験生徒の一覧も、先生が1人の試験で撮る。2人で採点する試験では「採点担当」の
    // タブが増え、同じ記事の 27・28 とタブの数がそろわない
    await captureOptional("ch2-exam-prep/19-exam-students.png", async () => {
      await clickWhenReady(page.getByRole("tab", { name: "受験生徒一覧" }))
      await page.waitForTimeout(800)
      await ss(page, "ch2-exam-prep/19-exam-students.png")
    })
  })
})

// ===========================
// 第3章: 採点と出力
// ===========================

test.describe.serial("第3章: 採点と出力", () => {
  test("3-1 答案アップロード", async () => {
    await nav(page, `/exams/${examId}/06-student-answers`)
    await ss(page, "ch3-scoring/01-student-answers.png")
  })

  test("3-1b 答案の取り込み（通常の手順）", async () => {
    // 2-9 で模範解答・採点領域（氏名欄を含む）・受験生徒（A組）を入れた試験に、
    // スキャンした答案の PDF（A組20名分）を取り込む
    await nav(page, `/exams/${regularExamId}/06-student-answers`)
    await captureOptional("ch3-scoring/21-answers-added.png", async () => {
      await page
        .locator('input[type="file"]')
        .first()
        .setInputFiles(uploadFiles.answerSheetsPdfPath)
      await expect(
        page.getByText(/個のファイルを追加しました/).first()
      ).toBeVisible({ timeout: 120_000 })
      await page.waitForTimeout(1500)
      await ss(page, "ch3-scoring/21-answers-added.png")
    })
    // ブログ記事の図: 表を下へスクロールしても、件数とボタンの行が上端に残る
    await captureOptional("blog/answer-placement-sticky.png", async () => {
      const placementHeading = page.getByRole("heading", { name: "答案配置" })
      await expect(placementHeading).toBeVisible()
      // 右下の「…を追加しました」の通知が消えてから撮る
      await expect(
        page.getByText(/個のファイルを追加しました/).first()
      ).toBeHidden({
        timeout: 20_000,
      })
      const box = await placementHeading.boundingBox()
      await page.mouse.move((box?.x ?? 400) + 200, (box?.y ?? 200) + 300)
      await page.mouse.wheel(0, 1200)
      await page.waitForTimeout(1000)
      await ss(page, "blog/answer-placement-sticky.png")
      await page.mouse.wheel(0, -5000)
      await page.waitForTimeout(500)
    })
    await captureOptional(
      "ch3-scoring/22-answers-name-preview.png",
      async () => {
        await clickWhenReady(page.getByRole("radio", { name: "氏名欄のみ" }))
        await page.waitForTimeout(1500)
        await ss(page, "ch3-scoring/22-answers-name-preview.png")
      }
    )
    await captureOptional("ch3-scoring/23-answers-uploaded.png", async () => {
      await clickWhenReady(
        page.getByRole("button", { name: "アップロード実行" })
      )
      await expect(
        page.getByText(/件の答案をアップロードしました/).first()
      ).toBeVisible({ timeout: 120_000 })
      await clickWhenReady(
        page.getByRole("tab", { name: "配置済み答案の確認" })
      )
      await page.waitForTimeout(1500)
      await ss(page, "ch3-scoring/23-answers-uploaded.png")
    })
  })

  test("3-2 一括採点（一覧表示）", async () => {
    await nav(page, `/exams/${examId}/07-score-at-once`)
    await page.waitForTimeout(2000)

    // 入るたびに出る選択画面。これ自体も撮っておく
    await captureOptional("ch3-scoring/02-scoring-mode-modal.png", async () => {
      await expect(page.getByText("採点操作モードを選択")).toBeVisible({
        timeout: 15_000,
      })
      await ss(page, "ch3-scoring/02-scoring-mode-modal.png")
      await chooseScoringMode(page)
    })

    await captureOptional("ch3-scoring/03-scoring-grid.png", async () => {
      await showAllScoredAnswers(page)
      await ss(page, "ch3-scoring/03-scoring-grid.png")
    })
  })

  test("3-3 一括採点（個別表示）", async () => {
    await captureOptional("ch3-scoring/04-scoring-individual.png", async () => {
      await clickWhenReady(page.getByRole("radio", { name: "個別表示" }))
      await page.waitForTimeout(2000)
      await ss(page, "ch3-scoring/04-scoring-individual.png")
    })

    // 選んでいる答案（佐藤 翔太の 1-(1)-ア）に覚え書きを書く。欄の外へ出ると残る
    await captureOptional("ch3-scoring/24-score-comment.png", async () => {
      const commentField = page.getByPlaceholder(
        "なぜこの点にしたか（自分用の覚え書き）"
      )
      await commentField.scrollIntoViewIfNeeded()
      await commentField.fill("答えは合っている。途中の書き直しは減点しない")
      await commentField.evaluate((field) => (field as HTMLElement).blur())
      await page.waitForTimeout(800)
      await ss(page, "ch3-scoring/24-score-comment.png")
    })
  })

  test("3-3b アノテーション（個別表示で描く）", async () => {
    // 描けるのは個別表示だけ。道具の棚のボタンは名前を持たず、割り当てキーは
    // 採点の操作とかち合う（t を押すと二重マークが付いて次の設問へ進んだ）ので、
    // 棚のボタンを**位置で**押す。位置は 1440×900 の画面で固定（CAPTURE_WIDTH）。
    // 答案の表示位置も、選んだ設問（1-(1)-ア）が中央に来るので毎回同じになる
    const paletteButton = {
      rectangle: { x: 288, y: 432 },
      text: { x: 288, y: 504 },
    }
    // 棚は消えている間 pointer-events: none で、押しても下の答案に抜ける。
    // 上にマウスを載せて出てくるのを待ってから押す
    // 押すとその道具の設定（色・太さ）の吹き出しが開き、次のクリックはそれを
    // 閉じるのに使われる。Esc で閉じてから描く
    const pressPaletteButton = async (button: { x: number; y: number }) => {
      await page.mouse.move(button.x, button.y)
      await page.waitForTimeout(500)
      await page.mouse.click(button.x, button.y)
      await page.waitForTimeout(300)
      await page.keyboard.press("Escape")
      await page.waitForTimeout(300)
    }
    await captureOptional(
      "ch3-scoring/18-annotation-text-dialog.png",
      async () => {
        await pressPaletteButton(paletteButton.text)
        await page.waitForTimeout(300)
        // 表の上の余白。右に置くと文字が表示域の右端で切れる
        await page.mouse.click(560, 360)
        const textDialog = page.getByRole("dialog", {
          name: "テキスト編集",
        })
        await expect(textDialog).toBeVisible()
        await textDialog
          .getByPlaceholder("テキストを入力してください...")
          .fill("よくできました")
        await ss(page, "ch3-scoring/18-annotation-text-dialog.png")
        await clickWhenReady(textDialog.getByRole("button", { name: /確定/ }))
        await expect(textDialog).toBeHidden()
      }
    )
    await captureOptional("ch3-scoring/19-annotation-drawn.png", async () => {
      await pressPaletteButton(paletteButton.rectangle)
      await page.waitForTimeout(300)
      // 1-(1)-ア の答えを長方形で囲む
      await page.mouse.move(560, 452)
      await page.mouse.down()
      await page.mouse.move(730, 528, { steps: 10 })
      await page.mouse.up()
      await page.waitForTimeout(800)
      // 道具の棚は3秒触らないと消えるので、撮る直前にその上を通る
      await page.mouse.move(300, 450)
      await ss(page, "ch3-scoring/19-annotation-drawn.png")
    })
    await captureOptional("ch3-scoring/20-annotation-list.png", async () => {
      await clickWhenReady(page.getByRole("tab", { name: "注釈" }))
      await page.waitForTimeout(1000)
      await ss(page, "ch3-scoring/20-annotation-list.png")
      await clickWhenReady(page.getByRole("tab", { name: "採点" }))
    })
  })

  test("3-4 一括採点（キーボード操作の道具立て）", async () => {
    await captureOptional(
      "ch3-scoring/05-scoring-keyboard-help.png",
      async () => {
        // 一覧表示へ戻す（個別表示のままだと採点の道具立てが出ない）
        await clickWhenReady(page.getByRole("radio", { name: "一覧表示" }))
        await page.waitForTimeout(1000)
        // ショートカット一覧を開くのはヘッダーの「ショートカットキー」
        await clickWhenReady(
          page.getByRole("button", { name: "ショートカットキー", exact: true })
        )
        await expect(
          page.getByRole("dialog", { name: "ショートカットキー" })
        ).toBeVisible()
        await page.waitForTimeout(500)
        await ss(page, "ch3-scoring/05-scoring-keyboard-help.png")
        await page.keyboard.press("Escape")
        await page.waitForTimeout(300)
      }
    )
  })

  test("3-5 採点確定（採点の不一致の裁定）", async () => {
    await nav(page, `/exams/${examId}/08-finalize`)
    await page.waitForTimeout(1500)
    await ss(page, "ch3-scoring/06-finalize.png")

    // 先頭の答案が選ばれた状態で開き、右パネルに採点者ごとの結果が出る
    await captureOptional("ch3-scoring/07-finalize-decision.png", async () => {
      await expect(page.getByText("採点者の結果").first()).toBeVisible({
        timeout: 15_000,
      })
      // 06 と同じ絵にならないよう、右のパネルを「採点者の結果」まで送る。
      // ほかの先生の覚え書きが読めるのはここだけ（seedSecondGrader が書いている）
      await page
        .getByText("採点者の結果")
        .last()
        .evaluate((heading) =>
          heading.scrollIntoView({ block: "start", behavior: "instant" })
        )
      await page.waitForTimeout(600)
      await ss(page, "ch3-scoring/07-finalize-decision.png")
    })

    // 1件だけ実際に裁定する（判定キーで確定し、次の答案へ進む）。確定は監査ログにも
    // 判定と得点の差分つきで残るので、監査ログの絵（4-7）が「試験を編集しました」
    // だけにならない
    await captureOptional("（08 で1件を確定する）", async () => {
      await page.keyboard.press("e")
      await expect(page.getByText("確定済み 1件")).toBeVisible({
        timeout: 15_000,
      })
    })
  })

  test("3-6 結果出力", async () => {
    // 採点確定の図のために残した食い違いを裁定し終えてから撮る。残したままだと
    // 問題分析の識別係数・D値・α が全行「---」になる（全設問が確定した生徒だけで
    // 計算するため）
    runSeedCommand("resolveRemainingConflicts", [examId, IDS.userId])

    await nav(page, `/exams/${examId}/09-export`)
    await page.waitForTimeout(1500)
    // 画像の名前を「08」＋「-export」と綴らないこと。段の改名（結果の段は 09 へ
    // 移った）の取り残しを走査する規約テスト（`workflowStepDefinitions.test.ts` の
    // 「改名の取り残し」）が、その綴りをリポジトリ全体で禁じている
    await ss(page, "ch3-scoring/08-result-export.png")

    // 左のカード: 統計対象学級 / 生徒選択 / プレビュー。
    // 初期のタブは「生徒選択」なので、その絵は上の 08 が兼ねる（別に撮ると
    // 08 と同じ絵が2枚になる）
    const selectionTabs: [string, string][] = [
      ["統計対象学級", "ch3-scoring/09-export-class-stats.png"],
    ]
    for (const [tabName, relativePath] of selectionTabs) {
      await captureOptional(relativePath, async () => {
        await clickWhenReady(page.getByRole("tab", { name: tabName }))
        await page.waitForTimeout(800)
        await ss(page, relativePath)
      })
    }

    // 右のカードで選んだ書き出しの種類が、左の「プレビュー」に何を出すかを決める。
    // 先に Excel を選ばないと、プレビューは答案PDFのままで表が出ない
    await captureOptional(
      "ch3-scoring/11-export-excel-options.png",
      async () => {
        await clickWhenReady(page.getByRole("tab", { name: "採点データExcel" }))
        await page.waitForTimeout(800)
        await ss(page, "ch3-scoring/11-export-excel-options.png")
      }
    )

    // プレビューの中にもう一段タブがある（得点一覧・正誤一覧・問題分析・S-P表・得点分布）
    await captureOptional(
      "ch3-scoring/12-export-preview-scores.png",
      async () => {
        await clickWhenReady(page.getByRole("tab", { name: "プレビュー" }))
        await expect(page.getByRole("tab", { name: "得点一覧" })).toBeVisible({
          timeout: 60_000,
        })
        await page.waitForTimeout(1000)
        await ss(page, "ch3-scoring/12-export-preview-scores.png")
      }
    )
    const previewTabs: [string, string][] = [
      ["正誤一覧", "ch3-scoring/13-export-preview-correctness.png"],
      ["問題分析", "ch3-scoring/14-export-preview-item-analysis.png"],
      ["S-P表", "ch3-scoring/15-export-preview-sp-table.png"],
      ["得点分布", "ch3-scoring/16-export-preview-distribution.png"],
    ]
    for (const [tabName, relativePath] of previewTabs) {
      await captureOptional(relativePath, async () => {
        await clickWhenReady(page.getByRole("tab", { name: tabName }))
        await page.waitForTimeout(800)
        await ss(page, relativePath)
      })
    }

    // 個人成績表の設定（箱ひげ図など、通知書に載せるものを選ぶ）
    await captureOptional(
      "ch3-scoring/17-export-individual-report.png",
      async () => {
        await clickWhenReady(
          page.getByRole("tab", { name: "試験採点結果個表PDF" })
        )
        await page.waitForTimeout(800)
        await ss(page, "ch3-scoring/17-export-individual-report.png")
      }
    )
  })
})

// ===========================
// 第3章の続き: 何人かで採点する試験（ブログ記事の図）
// ===========================

/**
 * 成績算出を作る前（第4章の前）に撮る。成績算出で使われるとロックの帯が出て、
 * 採点の画面の図に要らないものが写る。
 */
test.describe.serial("第3章の続き: メンバーと匿名採点", () => {
  test("3-7 試験メンバー管理と匿名採点の固定", async () => {
    await nav(page, `/exams/${examId}`)
    const memberDialog = page.getByRole("dialog", { name: "試験メンバー管理" })

    // 2人（所有者の山田 太郎・採点者の大槻 里美）がいる試験
    await captureOptional("ch3-scoring/25-exam-members.png", async () => {
      await clickWhenReady(
        page.getByRole("button", { name: "メンバー", exact: true })
      )
      await expect(memberDialog).toBeVisible()
      await expect(memberDialog.getByText("大槻 里美")).toBeVisible()
      await page.waitForTimeout(500)
      await ss(page, "ch3-scoring/25-exam-members.png")
    })

    // 固定をオンにする。大槻 里美は結果出力を許可されているので、その注意も出る
    await captureOptional(
      "ch3-scoring/26-anonymous-scoring-enforced.png",
      async () => {
        const enforceSwitch = memberDialog.getByRole("switch", {
          name: "匿名採点を固定する",
        })
        await clickWhenReady(enforceSwitch)
        await expect(enforceSwitch).toBeChecked()
        await expect(
          memberDialog.getByText(/結果出力を許可している採点者が/)
        ).toBeVisible()
        await page.waitForTimeout(500)
        await ss(page, "ch3-scoring/26-anonymous-scoring-enforced.png")
        await page.keyboard.press("Escape")
        await expect(memberDialog).toBeHidden()
      }
    )
  })

  test("3-8 採点者から見た匿名採点", async () => {
    // この試験の採点領域は設問だけで、塗りつぶす氏名欄が無い。撮る間だけ足す
    const nameRegionIds = runSeedCommand("addNameRegions", [
      examId,
      TEMPLATE_PATH,
    ])
    try {
      await switchUser("大槻 里美")
      await nav(page, `/exams/${examId}/07-score-at-once`)
      // 採点操作モードの選択はユーザーごとに覚えるので、大槻 里美には初めて出る
      const modeModalShown = await page
        .getByText("採点操作モードを選択")
        .waitFor({ timeout: 10_000 })
        .then(
          () => true,
          () => false
        )
      if (modeModalShown) await chooseScoringMode(page)

      // 個別表示の全体表示: 答案の氏名欄・受験番号欄が灰色に塗られ、名前は「匿名 n」に
      // なる。全体表示のボタンは道具の棚の3つ目（名前を持たないので、3-3b と同じく
      // 位置で押す）
      await captureOptional(
        "ch3-scoring/27-anonymous-scoring-grader.png",
        async () => {
          await clickWhenReady(page.getByRole("radio", { name: "個別表示" }))
          await page.waitForTimeout(2000)
          const maximizeButton = { x: 288, y: 243 }
          await page.mouse.move(maximizeButton.x, maximizeButton.y)
          await page.waitForTimeout(500)
          await page.mouse.click(maximizeButton.x, maximizeButton.y)
          await page.waitForTimeout(1000)
          // 仮の名前は右のパネルの「生徒答案」の欄に出る。見える位置へ送る
          const pseudonym = page.getByText(/匿名 \d+/).first()
          await expect(pseudonym).toBeAttached({ timeout: 15_000 })
          await pseudonym.evaluate((element) =>
            element.scrollIntoView({ block: "center", behavior: "instant" })
          )
          // 道具の棚は3秒触らないと消える。答案の左端に被さるので、離れて消えるのを待つ。
          // 行き先は答案の右の余白（右のパネルの上だとボタンの説明が出る）
          await page.mouse.move(900, 700)
          await page.waitForTimeout(3500)
          await ss(page, "ch3-scoring/27-anonymous-scoring-grader.png")
          await clickWhenReady(page.getByRole("radio", { name: "一覧表示" }))
        }
      )
    } finally {
      await switchUser("山田 太郎")
      runSeedCommand("deleteCropRegions", [nameRegionIds])
      runSeedCommand("setAnonymousScoringEnforced", [examId, false])
    }
  })

  test("3-9 採点マークと点数の表示設定の mm の欄", async () => {
    await nav(page, `/exams/${examId}/09-export`)
    await captureOptional("ch3-scoring/28-export-overlay-mm.png", async () => {
      await clickWhenReady(page.getByRole("tab", { name: "採点済み答案PDF" }))
      await page.waitForTimeout(800)
      // mm の欄は設定の下のほう。最初の「左右(mm)」が上に来るまで送る
      const firstOffsetLabel = page.getByText("左右(mm)").first()
      await expect(firstOffsetLabel).toBeVisible({ timeout: 15_000 })
      await firstOffsetLabel.evaluate((label) =>
        label.scrollIntoView({ block: "center", behavior: "instant" })
      )
      await page.waitForTimeout(600)
      await ss(page, "ch3-scoring/28-export-overlay-mm.png")
    })
  })
})

// ===========================
// 第4章: 成績算出・試験外成績資料・その他
// ===========================

test.describe.serial("第4章: 成績算出・その他", () => {
  test("4-0 成績・資料データ追加", async () => {
    gradeId = runSeedCommand("seedGradeProject", [
      examId,
      studentIds,
      classAId,
      classBId,
      subtotalIds,
      TEMPLATE_PATH,
    ])
    courseworkId = runSeedCommand("seedCoursework", [
      studentIds,
      classAId,
      classBId,
    ])
    // 成績のデータソース画面に資料の入力状況が写るよう、資料の評価項目を成績へつなぐ
    runSeedCommand("linkCourseworkToGrade", [gradeId, courseworkId])
  })

  test("4-1 成績算出", async () => {
    await nav(page, "/grades")
    await ss(page, "ch4-grades/01-grade-list.png")

    // 概要（旧 01-setup。フォルダごと畳まれて概要ページになった）
    await nav(page, `/grades/${gradeId}`)
    await ss(page, "ch4-grades/02-grade-overview.png")

    const gradeSteps: [string, string][] = [
      ["01-students", "ch4-grades/03-grade-students.png"],
      ["02-items", "ch4-grades/04-grade-data-sources.png"],
      ["03-boundaries", "ch4-grades/05-grade-boundaries.png"],
      ["04-comparisons", "ch4-grades/06-grade-comparisons.png"],
    ]
    for (const [stepFolder, relativePath] of gradeSteps) {
      await nav(page, `/grades/${gradeId}/${stepFolder}`)
      await ss(page, relativePath)
    }
  })

  test("4-2 成績算出 - 結果", async () => {
    await nav(page, `/grades/${gradeId}/05-results`)
    await page.waitForTimeout(2000)
    await ss(page, "ch4-grades/07-grade-results.png")

    // 分布のタブは**成績項目の名前**（箱ひげ・問題分析はここには無い）
    await captureOptional("ch4-grades/08-grade-distribution.png", async () => {
      await clickWhenReady(page.getByRole("tab", { name: "思考・判断・表現" }))
      await page.waitForTimeout(800)
      await ss(page, "ch4-grades/08-grade-distribution.png")
    })
  })

  test("4-3 成績算出 - 出力", async () => {
    await nav(page, `/grades/${gradeId}/06-export`)
    await page.waitForTimeout(1000)
    await ss(page, "ch4-grades/09-grade-export-selection.png")

    await captureOptional(
      "ch4-grades/10-grade-export-preview.png",
      async () => {
        await clickWhenReady(page.getByRole("tab", { name: "プレビュー" }))
        await page.waitForTimeout(1500)
        await ss(page, "ch4-grades/10-grade-export-preview.png")
      }
    )
  })

  test("4-4 試験外成績資料", async () => {
    await nav(page, "/coursework")
    await ss(page, "ch4-grades/11-coursework-list.png")

    await nav(page, `/coursework/${courseworkId}`)
    await ss(page, "ch4-grades/12-coursework-overview.png")

    const courseworkSteps: [string, string][] = [
      ["02-students", "ch4-grades/13-coursework-students.png"],
      ["03-items", "ch4-grades/14-coursework-items.png"],
      ["04-scores", "ch4-grades/15-coursework-scores.png"],
      ["05-results", "ch4-grades/16-coursework-results.png"],
    ]
    for (const [stepFolder, relativePath] of courseworkSteps) {
      await nav(page, `/coursework/${courseworkId}/${stepFolder}`)
      await page.waitForTimeout(600)
      if (stepFolder === "04-scores") {
        // 評価項目1つにつき4列あり、表が横に長い。サイドバーを畳んで幅を空ける
        // （開閉は画面ごとに戻るので、開いた後に押す）
        await clickWhenReady(
          page.getByRole("button", { name: "サイドバーを閉じる" })
        )
        await page.waitForTimeout(400)
      }
      await ss(page, relativePath)
    }
  })

  test("4-4b 変換表に無い資料評価記号", async () => {
    // 変換表（A/B/C）に無い記号を数人に入れる。撮り終えたら元に戻す（成績算出の
    // 図とヒーロー画像は、このあと元の値で撮る）
    const originalLetterValues = runSeedCommand("setCourseworkLetterValues", [
      courseworkId,
      "取り組みの様子",
      [
        { customOrder: 2, letterValue: "A+" },
        { customOrder: 5, letterValue: "A+" },
        { customOrder: 9, letterValue: "Ｂ" },
      ],
    ])

    try {
      await captureOptional(
        "ch4-grades/28-coursework-unlisted-notice.png",
        async () => {
          await nav(page, `/coursework/${courseworkId}/03-items`)
          await page.waitForTimeout(600)
          await page
            .getByText(/変換表にない資料評価記号が入力されています/)
            .scrollIntoViewIfNeeded()
          await ss(page, "ch4-grades/28-coursework-unlisted-notice.png")
        }
      )

      // ロック中の表は入力欄にならず、赤いマスも出ない。貼り付けも編集できるときだけ
      // 効くので、ロックを解除してから撮る
      await nav(page, `/coursework/${courseworkId}/04-scores`)
      await page.waitForTimeout(600)
      await clickWhenReady(page.getByRole("button", { name: "ロックを解除" }))
      await clickWhenReady(
        page.getByRole("alertdialog").getByRole("button", { name: "編集する" })
      )
      await page.waitForTimeout(600)

      await captureOptional(
        "ch4-grades/27-coursework-unlisted-cells.png",
        async () => {
          // 説明はマスの title（OS が描くツールチップ）なので図には写らない。
          // 赤いマスになっていることだけ確かめて撮る
          await expect
            .poll(() =>
              page.evaluate(
                () =>
                  Array.from(document.querySelectorAll("input")).filter(
                    (input) =>
                      input.title ===
                      "想定していない値です（入力どおり保存します）"
                  ).length
              )
            )
            .toBeGreaterThan(0)
          await page.waitForTimeout(300)
          await ss(page, "ch4-grades/27-coursework-unlisted-cells.png")
        }
      )

      await captureOptional(
        "ch4-grades/29-coursework-fullwidth-paste.png",
        async () => {
          // 入力欄の値は名前に入らないので、値で探して選ぶ（貼り付けの起点になる）
          await page.evaluate(() => {
            const target = Array.from(document.querySelectorAll("input")).find(
              (input) => input.value === "Ｂ"
            )
            target?.focus()
          })
          await page
            .locator("table")
            .first()
            .evaluate((table) => {
              const clipboard = new DataTransfer()
              clipboard.setData("text/plain", "Ｂ")
              table.dispatchEvent(
                new ClipboardEvent("paste", {
                  clipboardData: clipboard,
                  bubbles: true,
                  cancelable: true,
                })
              )
            })
          const pasteDialog = page.getByRole("alertdialog", {
            name: "全角文字が検知されました",
          })
          await expect(pasteDialog).toBeVisible()
          await page.waitForTimeout(300)
          await ss(page, "ch4-grades/29-coursework-fullwidth-paste.png")
          await clickWhenReady(
            pasteDialog.getByRole("button", { name: "そのまま貼り付ける" })
          )
          await expect(pasteDialog).toBeHidden()
        }
      )
    } finally {
      runSeedCommand("setCourseworkLetterValues", [
        courseworkId,
        "取り組みの様子",
        originalLetterValues,
      ])
    }
  })

  test("4-5 PDF加工", async () => {
    await nav(page, "/pdf-tools")
    // ファイルの選択はネイティブのダイアログなので、答案の PDF を返すよう差し替える
    await captureOptional("ch4-grades/17-pdf-tools.png", async () => {
      await electronApp.evaluate(({ ipcMain }, filePath) => {
        ipcMain.removeHandler("pdf-tools:select-files")
        ipcMain.handle("pdf-tools:select-files", async () => ({
          canceled: false,
          filePaths: [filePath],
        }))
      }, uploadFiles.answerSheetsPdfPath)
      await clickWhenReady(
        page.getByText("ドラッグ&ドロップ または クリックしてPDFファイルを選択")
      )
      const addedToast = page.getByText(/件のファイルを追加しました/).first()
      await expect(addedToast).toBeVisible({ timeout: 60_000 })
      // 通知が右下の書き出しボタンに被さるので、消えてから撮る
      await expect(addedToast).toBeHidden({ timeout: 15_000 })
      await page.waitForTimeout(500)
      await ss(page, "ch4-grades/17-pdf-tools.png")
    })
  })

  test("4-6 設定", async () => {
    await nav(page, "/settings/keyboard")
    await ss(page, "ch4-grades/18-settings-keyboard.png")

    // 設定は項目ごとのページ（/settings/<項目>）
    const settingsSections: [string, string][] = [
      ["/settings/screen", "ch4-grades/19-settings-screen.png"],
      ["/settings/display", "ch4-grades/20-settings-display.png"],
      ["/settings/fiscal-year", "ch4-grades/21-settings-fiscal-year.png"],
      ["/settings/users", "ch4-grades/22-settings-user.png"],
    ]
    for (const [settingsPath, relativePath] of settingsSections) {
      await captureOptional(relativePath, async () => {
        await nav(page, settingsPath)
        await page.waitForTimeout(600)
        await ss(page, relativePath)
      })
    }

    // 同期設定は設定から独立した画面（サイドバーの項目）
    await captureOptional("ch4-grades/23-settings-sync.png", async () => {
      await nav(page, "/sync")
      await page.waitForTimeout(600)
      await showExampleStoragePaths(page)
      await ss(page, "ch4-grades/23-settings-sync.png")
    })
  })

  test("4-7 操作履歴", async () => {
    // ここまでの UI 操作（試験の作成・名前や日付の書き換え・学級追加・タグ付け・
    // 領域設定の編集）が記録されている。種を直に入れて水増しはしない
    await nav(page, "/audit-logs")
    await page.waitForTimeout(1000)
    await ss(page, "ch4-grades/24-audit-logs.png")
  })

  test("4-8 生徒の詳細", async () => {
    await nav(page, `/students/${studentIds[0]}`)
    await page.waitForTimeout(1500)
    await ss(page, "ch4-grades/25-student-detail.png")

    await captureOptional(
      "ch4-grades/26-student-detail-membership.png",
      async () => {
        await clickWhenReady(page.getByRole("tab", { name: "学級の在籍" }))
        await page.waitForTimeout(800)
        await ss(page, "ch4-grades/26-student-detail-membership.png")
      }
    )
  })

  test("4-9 取り込みで、両方にあるデータの扱いを選ぶ", async () => {
    // 先生が1人の試験を書き出し、同じものを取り込みに掛ける。どれも両方にあるので
    // 「上書きする」「新しい方を残す」「別で追加する」を選ぶ段まで進む。取り込みはしない。
    // 書き出しは監査ログに残るので、操作履歴の図（4-7）より後に置く
    const archiveDir = path.join(TEST_DATA_DIR, "temp-archive")
    fs.rmSync(archiveDir, { recursive: true, force: true })
    fs.mkdirSync(archiveDir, { recursive: true })
    const archivePath = path.join(archiveDir, "第１回確認テスト 中２数学.sao")

    await captureOptional(
      "ch4-grades/30-import-action-choice.png",
      async () => {
        await page.evaluate(
          ({ examIdToExport, outputPath }) =>
            window.electronAPI.unifiedArchive.export({
              selection: { roots: { Exam: [examIdToExport] } },
              outputPath,
            }),
          { examIdToExport: regularExamId, outputPath: archivePath }
        )
        // ファイルを選ぶダイアログはネイティブなので、書き出したものを返すよう差し替える
        await electronApp.evaluate(({ ipcMain }, selectedPath) => {
          ipcMain.removeHandler("unifiedArchive:selectAnyImportFile")
          ipcMain.handle("unifiedArchive:selectAnyImportFile", async () => ({
            path: selectedPath,
            kind: "sao",
          }))
        }, archivePath)

        await nav(page, "/exams")
        await clickWhenReady(page.getByRole("button", { name: "取り込み" }))
        const choice = page.getByText("新しい方を残す", { exact: true })
        await expect(choice).toBeVisible({ timeout: 60_000 })
        await choice.scrollIntoViewIfNeeded()
        await page.waitForTimeout(600)
        await ss(page, "ch4-grades/30-import-action-choice.png")
        await page.keyboard.press("Escape")
        await page.waitForTimeout(500)
      }
    )
  })
})

// ===========================
// 第4章の続き: ブログ記事の図
// ===========================

/**
 * 記事にだけ使う図。一時的に足したデータ（在籍予定の学級・比較の相手の成績算出）は
 * 撮り終えたら消す。このあとのヒーロー画像は元のデータで撮る。
 */
test.describe.serial("第4章の続き: ブログ記事の図", () => {
  test("4-10 成績算出で使われている試験のロックの帯", async () => {
    await nav(page, `/exams/${examId}`)
    await captureOptional("ch4-grades/31-exam-grade-lock.png", async () => {
      await expect(
        page.getByText(
          "この試験は成績算出で使われているため、ロックしています。"
        )
      ).toBeVisible({ timeout: 15_000 })
      await expect(
        page.getByRole("button", { name: "ロックを解除" })
      ).toBeVisible()
      await ss(page, "ch4-grades/31-exam-grade-lock.png")
    })
  })

  test("4-11 成績算出の比較の記号（強調）", async () => {
    const comparisonGradeId = runSeedCommand("seedComparisonGrade", [
      gradeId,
      courseworkId,
      studentIds,
      classAId,
      classBId,
    ])
    try {
      await nav(page, `/grades/${gradeId}/05-results`)
      await page.waitForTimeout(1500)
      await captureOptional(
        "ch4-grades/32-grade-results-comparison.png",
        async () => {
          await clickWhenReady(page.getByRole("radio", { name: "強調" }))
          await expect(page.getByRole("radio", { name: "強調" })).toBeChecked()
          await page.waitForTimeout(800)
          await ss(page, "ch4-grades/32-grade-results-comparison.png")
          // 変化の表示はユーザーの設定に残るので、既定の「記号」へ戻す
          await clickWhenReady(page.getByRole("radio", { name: "記号" }))
        }
      )
    } finally {
      runSeedCommand("deleteGrade", [comparisonGradeId])
    }
  })

  test("4-12 データ書き出し（関連で入るもの）", async () => {
    await nav(page, "/data-export")
    await captureOptional("ch4-grades/33-data-export.png", async () => {
      await clickWhenReady(
        page.getByRole("option", { name: /第２回定期テスト 中２数学/ }).first()
      )
      await expect(page.getByText("関連で入る").first()).toBeVisible({
        timeout: 30_000,
      })
      await page.waitForTimeout(800)
      await ss(page, "ch4-grades/33-data-export.png")
    })
  })

  test("4-13 用語集", async () => {
    await nav(page, "/glossary")
    await captureOptional("ch4-grades/34-glossary.png", async () => {
      const entry = page.locator("#glossary-term-scoreConflict")
      await expect(entry).toBeVisible({ timeout: 15_000 })
      await entry.evaluate((element) =>
        element.scrollIntoView({ block: "start", behavior: "instant" })
      )
      await page.waitForTimeout(600)
      await ss(page, "ch4-grades/34-glossary.png")
    })
  })

  test("4-14 生徒管理の在籍予定", async () => {
    // 2年A組の20名を、次の4月1日から3年A組に入れる（一覧の上のほうに「予定」が並ぶ）
    const upcomingClassroomId = runSeedCommand("seedUpcomingClassroom", [
      studentIds.slice(0, 20),
    ])
    try {
      await nav(page, "/students")
      await captureOptional(
        "ch4-grades/35-student-list-upcoming.png",
        async () => {
          await expect(
            page.getByText("予定", { exact: true }).first()
          ).toBeVisible({ timeout: 15_000 })
          await ss(page, "ch4-grades/35-student-list-upcoming.png")
        }
      )
    } finally {
      runSeedCommand("deleteClassroom", [upcomingClassroomId])
    }
  })
})

// ===========================
// ブログ記事の図（2026-12 の下書き6本）
// ===========================

test.describe.serial("ブログ記事の図（2026-12）", () => {
  test("B-1 小計点の表・確認ダイアログ", async () => {
    await nav(page, `/exams/${examId}/04-question-group`)
    // 成績算出で使われていてロックされているので、解除してから操作する
    await captureOptional("blog/dialog-lock-warning.png", async () => {
      await clickWhenReady(page.getByRole("button", { name: "ロックを解除" }))
      await expect(page.getByRole("alertdialog")).toBeVisible()
      await page.waitForTimeout(500)
      await ss(page, "blog/dialog-lock-warning.png")
      await clickWhenReady(page.getByRole("button", { name: "編集する" }))
      await page.waitForTimeout(1000)
    })
    await captureOptional("blog/subtotal-matrix-totals.png", async () => {
      await expect(
        page.getByRole("button", { name: "すべての対応付けを解除" })
      ).toBeVisible()
      await ss(page, "blog/subtotal-matrix-totals.png")
    })
    await captureOptional("blog/dialog-destructive.png", async () => {
      await clickWhenReady(
        page.getByRole("button", { name: "すべての対応付けを解除" })
      )
      await expect(
        page.getByText("すべての対応付けを解除しますか？")
      ).toBeVisible()
      await page.waitForTimeout(500)
      await ss(page, "blog/dialog-destructive.png")
      await clickWhenReady(page.getByRole("button", { name: "キャンセル" }))
      await page.waitForTimeout(500)
    })
    await captureOptional("blog/dialog-warning.png", async () => {
      // 小計点グループの行の右端のゴミ箱（この試験から外す）
      await clickWhenReady(page.locator("button.text-destructive").first())
      await expect(page.getByText(/をこの試験から外しますか？/)).toBeVisible()
      await page.waitForTimeout(500)
      await ss(page, "blog/dialog-warning.png")
      await clickWhenReady(page.getByRole("button", { name: "キャンセル" }))
      await page.waitForTimeout(500)
    })
    // 小計点グループをまだ使っていない試験で「グループを追加」を開くと、使っている試験が並ぶ
    await nav(page, `/exams/${regularExamId}/04-question-group`)
    await captureOptional("blog/subtotal-group-usage.png", async () => {
      await clickWhenReady(page.getByRole("button", { name: "グループを追加" }))
      const dialog = page.getByRole("dialog")
      await expect(dialog.getByText("小計点グループを選択")).toBeVisible()
      await expect(dialog.getByText(/使用中 \d+試験/).first()).toBeVisible()
      const showAll = dialog.getByText("すべて表示").first()
      if (await showAll.isVisible()) await showAll.click()
      await page.waitForTimeout(600)
      await ss(page, "blog/subtotal-group-usage.png")
      await page.keyboard.press("Escape")
      await page.waitForTimeout(500)
    })
  })

  test("B-2 サイドバー", async () => {
    await nav(page, "/exams")
    await captureOptional("blog/sidebar-open.png", async () => {
      await expect(
        page.getByRole("button", { name: "サイドバーを閉じる" })
      ).toBeVisible()
      await ss(page, "blog/sidebar-open.png")
    })
    await captureOptional("blog/sidebar-collapsed.png", async () => {
      await clickWhenReady(
        page.getByRole("button", { name: "サイドバーを閉じる" })
      )
      await page.waitForTimeout(800)
      await ss(page, "blog/sidebar-collapsed.png")
      await clickWhenReady(
        page.getByRole("button", { name: "サイドバーを開く" })
      )
      await page.waitForTimeout(800)
    })
    // 幅を 768px より狭めると、サイドバーは本文の上に表示する引き出しになる
    try {
      await setCaptureViewport(720, CAPTURE_HEIGHT)
      await nav(page, "/exams")
      await captureOptional("blog/sidebar-narrow.png", async () => {
        await ss(page, "blog/sidebar-narrow.png")
      })
      await captureOptional("blog/sidebar-narrow-open.png", async () => {
        await clickWhenReady(
          page.getByRole("button", { name: "サイドバーを開く" }).first()
        )
        await page.waitForTimeout(800)
        await ss(page, "blog/sidebar-narrow-open.png")
        await page.keyboard.press("Escape")
        await page.waitForTimeout(500)
      })
    } finally {
      await setCaptureViewport(CAPTURE_WIDTH, CAPTURE_HEIGHT)
    }
  })

  test("B-3 解答用紙作成の OMR マーカーの警告", async () => {
    await nav(page, `/answer-sheet-builder/${IDS.asbDefId}/01-edit`)
    await page.waitForTimeout(1500)
    await captureOptional("blog/asb-omr-warning.png", async () => {
      await clickWhenReady(page.getByRole("tab", { name: /OMR/ }))
      await page.waitForTimeout(600)
      const sizeRow = page
        .getByText("サイズ", { exact: true })
        .last()
        .locator("xpath=..")
      const sizeSlider = sizeRow.getByRole("slider")
      const originalSize =
        (await sizeSlider.getAttribute("aria-valuenow")) ?? ""
      if (!originalSize) throw new Error("OMRマーカーのサイズが読めません")
      try {
        await sizeSlider.focus()
        await sizeSlider.press("End")
        await expect(
          page.getByText(/OMRマーカー(と記入欄の間が|が記入欄に)/).first()
        ).toBeVisible()
        await page.waitForTimeout(800)
        await ss(page, "blog/asb-omr-warning.png")
      } finally {
        await sizeRow.locator("span.cursor-pointer").last().dblclick()
        const editor = sizeRow.getByRole("spinbutton")
        await editor.fill(originalSize)
        await editor.press("Enter")
        await page.waitForTimeout(800)
      }
    })
  })

  test("B-4 PDF加工の Nin1", async () => {
    // 試験採点結果個表の PDF を作る。アプリは一時フォルダに書いて既定のアプリで開くので、
    // 開くところだけ差し替えて、書いた場所を受け取る
    let individualReportPdfPath = ""
    await nav(page, `/exams/${examId}/09-export`)
    await captureOptional("blog/(個表PDFの作成)", async () => {
      await electronApp.evaluate(({ shell }) => {
        const globalState = globalThis as unknown as { lastOpenedPath?: string }
        shell.openPath = async (openedPath: string) => {
          globalState.lastOpenedPath = openedPath
          return ""
        }
      })
      await clickWhenReady(
        page.getByRole("tab", { name: "試験採点結果個表PDF" })
      )
      await clickWhenReady(
        page.getByRole("button", { name: "試験採点結果個表PDFをダウンロード" })
      )
      await expect
        .poll(
          () =>
            electronApp.evaluate(
              () =>
                (globalThis as unknown as { lastOpenedPath?: string })
                  .lastOpenedPath ?? ""
            ),
          { timeout: 120_000 }
        )
        .not.toBe("")
      const openedPath = await electronApp.evaluate(
        () =>
          (globalThis as unknown as { lastOpenedPath?: string })
            .lastOpenedPath ?? ""
      )
      individualReportPdfPath = path.join(
        TEST_DATA_DIR,
        "uploads",
        "試験採点結果個表.pdf"
      )
      fs.copyFileSync(openedPath, individualReportPdfPath)
    })

    const selectFiles = async (filePaths: string[]) => {
      await electronApp.evaluate(({ ipcMain }, paths) => {
        ipcMain.removeHandler("pdf-tools:select-files")
        ipcMain.handle("pdf-tools:select-files", async () => ({
          canceled: false,
          filePaths: paths,
        }))
      }, filePaths)
      await clickWhenReady(
        page.getByText("ドラッグ&ドロップ または クリックしてPDFファイルを選択")
      )
      const addedToast = page.getByText(/件のファイルを追加しました/).first()
      await expect(addedToast).toBeVisible({ timeout: 60_000 })
      await expect(addedToast).toBeHidden({ timeout: 15_000 })
      await page.waitForTimeout(800)
    }
    const choosePagesPerSheet = async (option: string) => {
      await clickWhenReady(
        page.getByRole("button", { name: /1面のページ数$/ }).first()
      )
      await clickWhenReady(
        page.getByRole("option", { name: option, exact: true })
      )
      await page.waitForTimeout(1500)
    }

    await nav(page, "/pdf-tools")
    await captureOptional("blog/pdf-nin1-4in1.png", async () => {
      await selectFiles([uploadFiles.answerSheetsPdfPath])
      // ファイルの行を開くと、Nin1 と並べ方の欄が出る
      await clickWhenReady(
        page.getByText("答案_スキャン.pdf", { exact: true }).first()
      )
      await page.waitForTimeout(800)
      await choosePagesPerSheet("4in1")
      await ss(page, "blog/pdf-nin1-4in1.png")
    })
    await captureOptional("blog/pdf-2in1-before-drag.png", async () => {
      await choosePagesPerSheet("2in1")
      await ss(page, "blog/pdf-2in1-before-drag.png")
    })
    await captureOptional("blog/pdf-2in1-after-drag.png", async () => {
      // 3ページ目を2ページ目の位置へドラッグして、1面目を「1と3」にする
      const pageCard = (pageNumber: number) =>
        page
          .getByLabel(new RegExp(`答案_スキャン\\.pdf ${pageNumber}ページ`))
          .first()
      const fromBox = await pageCard(3).boundingBox()
      const toBox = await pageCard(2).boundingBox()
      if (!fromBox || !toBox) throw new Error("ページのカードが見つかりません")
      await page.mouse.move(
        fromBox.x + fromBox.width / 2,
        fromBox.y + fromBox.height / 2
      )
      await page.mouse.down()
      const steps = 15
      for (let step = 1; step <= steps; step++) {
        await page.mouse.move(
          fromBox.x +
            fromBox.width / 2 +
            ((toBox.x - fromBox.x) * step) / steps,
          fromBox.y +
            fromBox.height / 2 +
            ((toBox.y - fromBox.y) * step) / steps
        )
        await page.waitForTimeout(30)
      }
      await page.mouse.up()
      // カードの上にマウスが残ると回転・削除のボタンが重なるので、外へ動かす
      await page.mouse.move(1000, 60)
      await page.waitForTimeout(1500)
      await ss(page, "blog/pdf-2in1-after-drag.png")
    })

    await nav(page, "/pdf-tools")
    await captureOptional("blog/pdf-interleave-report.png", async () => {
      if (!individualReportPdfPath)
        throw new Error("個表の PDF を作れていません")
      await selectFiles([
        uploadFiles.answerSheetsPdfPath,
        individualReportPdfPath,
      ])
      await clickWhenReady(page.getByRole("radio", { name: "交互挿入" }))
      await page.waitForTimeout(1500)
      // 個表は1人2ページなので、個表のファイルを 2in1・2頁/組にする
      await clickWhenReady(
        page.getByRole("button", { name: /1面のページ数$/ }).nth(1)
      )
      await clickWhenReady(
        page.getByRole("option", { name: "2in1", exact: true })
      )
      await page.waitForTimeout(800)
      const reportGroupInput = page.getByRole("spinbutton").nth(1)
      await reportGroupInput.fill("2")
      await reportGroupInput.press("Tab")
      await page.mouse.move(1000, 60)
      await page.waitForTimeout(1500)
      await ss(page, "blog/pdf-interleave-report.png")
    })
  })
})

// ===========================
// ヒーロー画像（1920x1080ワイドショット）
// ===========================

test.describe.serial("ヒーロー画像", () => {
  test("hero images", async () => {
    // **ここだけは `setViewportSize()` を使う。** 1920 はこの開発機の画面より広く、
    // ウインドウを実際にその大きさにはできない。描くだけなら CDP の上書きで作れる
    // ので、幅を採って倍率を諦める（この5枚は1倍で焼き上がる）。上書きは以降ずっと
    // 効くので、**章を全部撮り終えた最後に置くこと**。
    // アノテーションの図のために描いた注記を消す（残すと消し忘れに見える）
    runSeedCommand("deleteDrawingAnnotations", [examId])
    await page.setViewportSize({ width: 1920, height: 1080 })
    await page.waitForTimeout(500)

    // 一括採点ワイドショット
    await nav(page, `/exams/${examId}/07-score-at-once`)
    await page.waitForTimeout(2500)
    await captureOptional("hero/01-scoring-wide.png", async () => {
      await showAllScoredAnswers(page)
      // この試験は成績算出で使っているのでロックの帯が出る。トップページと採点の記事の
      // 図には要らないので、**画面の表示だけ**隠す（成績算出に使っていない試験の見た目）
      await page
        .getByText(/成績算出で使われているため、ロックしています/)
        .evaluate((lockMessage) => {
          const lockBar = lockMessage.closest("div.border-b")
          if (lockBar instanceof HTMLElement) lockBar.style.display = "none"
        })
      await ss(page, "hero/01-scoring-wide.png")
    })

    // 解答用紙エディタ
    await nav(page, `/answer-sheet-builder/${IDS.asbDefId}/01-edit`)
    await page.waitForTimeout(1500)
    await ss(page, "hero/02-answer-sheet-builder.png")

    // 成績結果
    await nav(page, `/grades/${gradeId}/05-results`)
    await page.waitForTimeout(1500)
    await ss(page, "hero/03-grade-results.png")

    // 試験一覧
    await nav(page, "/exams")
    await ss(page, "hero/04-exam-list.png")

    // 生徒一覧
    await nav(page, "/students")
    await ss(page, "hero/05-student-list.png")
  })
})

// ===========================
// 取りこぼしの一覧
// ===========================

test.describe.serial("撮影の取りこぼし", () => {
  test("撮れなかった画面が無いこと", async () => {
    if (missedCaptures.length === 0) {
      console.log("\n=== 取りこぼし なし ===")
      return
    }
    const missedList = missedCaptures
      .map((missed) => `  - ${missed.relativePath}\n      ${missed.reason}`)
      .join("\n")
    throw new Error(
      `撮れなかったものが ${missedCaptures.length} 件あります:\n${missedList}\n\n` +
        `UI が変わって掴めなくなったのか、機能そのものが無くなったのかを見てから、` +
        `spec を直すか対象から外してください。`
    )
  })
})
