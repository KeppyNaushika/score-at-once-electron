/**
 * 20261220120000_asb_major_number_align のテスト
 *
 * 検証すること:
 * - 旧「四角」（numberDisplayMode = "boxed-top"）の行は上揃え・枠の中になる
 * - 旧「結合」（"multirow"）と想定外の値の行は中央揃え・枠の中になる
 * - id・時刻は変わらず、旧列は無くなる
 * - 新しい行の既定は中央揃え・枠の中
 * - 大問番号の太さの列が足され、既存の行も新しい行も標準
 *
 * 手順は「本マイグレーションの1つ手前まで適用 → 旧形状の行を投入 → 本マイグレーションだけを適用」。
 */
import Database from "better-sqlite3"
import * as fs from "fs"
import * as os from "os"
import * as path from "path"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import {
  applyAppMigration,
  buildDatabaseBeforeMigration,
} from "../helpers/preMigrationDatabase"

const TEST_ROOT = path.join(os.tmpdir(), "asb-major-number-align")
const DB_PATH = path.join(TEST_ROOT, "database.db")
const TARGET_MIGRATION = "20261220120000_asb_major_number_align"

vi.mock("../../electron-src/lib/prisma/databaseInitializer", () => ({
  getDatabasePath: () => DB_PATH,
}))

type SqliteDatabase = InstanceType<typeof Database>

const withDatabase = <T>(operation: (db: SqliteDatabase) => T): T => {
  const db = new Database(DB_PATH)
  try {
    return operation(db)
  } finally {
    db.close()
  }
}

const CREATED_AT = "2026-07-01T00:00:00.000+00:00"
const UPDATED_AT = "2026-08-02T03:04:05.000+00:00"

interface AsbDefinitionRow {
  id: string
  majorNumberVerticalAlign: string
  majorNumberPlacement: string
  createdAt: string
  updatedAt: string
}

describe(TARGET_MIGRATION, () => {
  beforeEach(async () => {
    fs.rmSync(TEST_ROOT, { recursive: true, force: true })
    fs.mkdirSync(TEST_ROOT, { recursive: true })
    await buildDatabaseBeforeMigration(DB_PATH, TARGET_MIGRATION)
  })

  afterEach(() => {
    fs.rmSync(TEST_ROOT, { recursive: true, force: true })
  })

  it("四角は上揃え、結合と想定外の値は中央揃えになり、どれも枠の中。id・時刻は変わらない", () => {
    withDatabase((db) => {
      db.pragma("foreign_keys = OFF")
      const insertDefinition = db.prepare(
        `INSERT INTO "AsbDefinition" ("id", "userId", "numberDisplayMode", "createdAt", "updatedAt")
         VALUES (?, 'user-1', ?, ?, ?)`
      )
      insertDefinition.run("asb-boxed", "boxed-top", CREATED_AT, UPDATED_AT)
      insertDefinition.run("asb-multirow", "multirow", CREATED_AT, UPDATED_AT)
      insertDefinition.run(
        "asb-unknown",
        "unknown-mode",
        CREATED_AT,
        UPDATED_AT
      )

      applyAppMigration(db, TARGET_MIGRATION)

      expect(
        db
          .prepare<[], AsbDefinitionRow>(
            `SELECT "id", "majorNumberVerticalAlign", "majorNumberPlacement", "createdAt", "updatedAt" FROM "AsbDefinition" ORDER BY "id"`
          )
          .all()
      ).toEqual([
        {
          id: "asb-boxed",
          majorNumberVerticalAlign: "top",
          majorNumberPlacement: "inside",
          createdAt: CREATED_AT,
          updatedAt: UPDATED_AT,
        },
        {
          id: "asb-multirow",
          majorNumberVerticalAlign: "middle",
          majorNumberPlacement: "inside",
          createdAt: CREATED_AT,
          updatedAt: UPDATED_AT,
        },
        {
          id: "asb-unknown",
          majorNumberVerticalAlign: "middle",
          majorNumberPlacement: "inside",
          createdAt: CREATED_AT,
          updatedAt: UPDATED_AT,
        },
      ])

      // 旧列は無くなる
      const columnNames = db
        .prepare<[], { name: string }>(
          `SELECT name FROM pragma_table_info('AsbDefinition')`
        )
        .all()
        .map((column) => column.name)
      expect(columnNames).not.toContain("numberDisplayMode")

      // 新しい行の既定は中央揃え・枠の中
      db.pragma("foreign_keys = OFF")
      db.prepare(
        `INSERT INTO "AsbDefinition" ("id", "userId", "updatedAt") VALUES ('asb-new', 'user-1', ?)`
      ).run(UPDATED_AT)
      expect(
        db
          .prepare<
            [],
            Pick<
              AsbDefinitionRow,
              "majorNumberVerticalAlign" | "majorNumberPlacement"
            >
          >(
            `SELECT "majorNumberVerticalAlign", "majorNumberPlacement" FROM "AsbDefinition" WHERE "id" = 'asb-new'`
          )
          .get()
      ).toEqual({
        majorNumberVerticalAlign: "middle",
        majorNumberPlacement: "inside",
      })

      // 大問番号の太さは、既存の行も新しい行も標準
      expect(
        db
          .prepare<[], { id: string; fontMajorNumberWeight: string }>(
            `SELECT "id", "fontMajorNumberWeight" FROM "AsbDefinition" ORDER BY "id"`
          )
          .all()
      ).toEqual([
        { id: "asb-boxed", fontMajorNumberWeight: "normal" },
        { id: "asb-multirow", fontMajorNumberWeight: "normal" },
        { id: "asb-new", fontMajorNumberWeight: "normal" },
        { id: "asb-unknown", fontMajorNumberWeight: "normal" },
      ])
    })
  })
})
