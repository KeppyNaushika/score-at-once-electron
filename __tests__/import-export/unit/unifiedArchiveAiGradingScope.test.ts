/**
 * 統合アーカイブ（.sao）での AI採点の記録（選べる項目 `aiGradingRecords`）の範囲と振り直し
 *
 * - 選ばなければ入らない（関連データではなく実験の記録。docs/vlm-grading-design.md）
 * - 選べば、書き出す試験の AI採点の回と、その中身（設問・資料・依頼・判定・確認）が全員分入る
 * - 採点と答案を外せば、受験生を指す判定と確認に出した答案が外れる
 * - 本人分だけにすれば、他の教員の回とその中身が外れる
 * - 「別で追加」で試験を振り直せば、AI採点の記録も振り直る
 *
 * DB を使わず、範囲の判定に要る列だけを持った合成の行で確かめる。
 */

import { describe, expect, it } from "vitest"

import {
  type ArchiveSelection,
  resolveArchiveScope,
} from "../../../electron-src/lib/export/unified-archive/archiveScopeResolver"
import { ARCHIVE_TABLES } from "../../../electron-src/lib/export/unified-archive/archiveTableRegistry"
import { renumberSeparateRows } from "../../../electron-src/lib/import/unified-archive/archiveRowReader"

/** 表名 → id → 外部キーの値（書いていない外部キーは null） */
const SYNTHETIC_ROWS: Readonly<
  Record<string, Readonly<Record<string, Readonly<Record<string, string>>>>>
> = {
  User: { teacher: {}, colleague: {} },
  Student: { student: {} },
  Exam: { exam: {} },
  ExamPage: { page: { examId: "exam" } },
  CropRegion: { region: { examPageId: "page" } },
  ExamStudent: { examStudent: { examId: "exam", studentId: "student" } },
  AiGradingSession: {
    teacherSession: { examId: "exam", userId: "teacher" },
    colleagueSession: { examId: "exam", userId: "colleague" },
  },
  AiGradingMaterial: { teacherMaterial: { sessionId: "teacherSession" } },
  AiGradingQuestion: {
    teacherQuestion: { sessionId: "teacherSession", cropRegionId: "region" },
    colleagueQuestion: {
      sessionId: "colleagueSession",
      cropRegionId: "region",
    },
  },
  AiGradingRequest: {
    teacherRequest: { questionId: "teacherQuestion" },
    colleagueRequest: { questionId: "colleagueQuestion" },
  },
  AiGradingJudgment: {
    teacherJudgment: {
      questionId: "teacherQuestion",
      requestId: "teacherRequest",
      examStudentId: "examStudent",
    },
    colleagueJudgment: {
      questionId: "colleagueQuestion",
      requestId: "colleagueRequest",
      examStudentId: "examStudent",
    },
  },
  AiGradingConfirmation: {
    teacherConfirmation: {
      questionId: "teacherQuestion",
      requestId: "teacherRequest",
    },
  },
  AiGradingConfirmationOption: {
    teacherOption: { confirmationId: "teacherConfirmation" },
  },
  AiGradingConfirmationMember: {
    teacherMember: {
      confirmationId: "teacherConfirmation",
      examStudentId: "examStudent",
    },
  },
}

const tableRows = new Map(
  Object.entries(SYNTHETIC_ROWS).map(([table, rowsById]) => {
    const columns = (ARCHIVE_TABLES[table]?.references ?? []).map(
      (reference) => reference.column
    )
    return [
      table,
      new Map(
        Object.entries(rowsById).map(([id, foreignKeys]) => [
          id,
          {
            id,
            values: Object.fromEntries([
              ["id", id],
              ...columns.map((column) => [column, foreignKeys[column] ?? null]),
            ]),
          },
        ])
      ),
    ]
  })
)

const AI_TABLES = [
  "AiGradingSession",
  "AiGradingMaterial",
  "AiGradingQuestion",
  "AiGradingRequest",
  "AiGradingJudgment",
  "AiGradingConfirmation",
  "AiGradingConfirmationOption",
  "AiGradingConfirmationMember",
]

const includedIds = (selection: ArchiveSelection) => {
  const scope = resolveArchiveScope(tableRows, selection)
  return Object.fromEntries(
    AI_TABLES.map((table) => [table, [...(scope.rows.get(table) ?? [])].sort()])
  )
}

describe("AI採点の記録の範囲", () => {
  it("選ばなければ入らない", () => {
    expect(
      Object.values(includedIds({ roots: { Exam: ["exam"] } })).flat()
    ).toEqual([])
  })

  it("選べば、試験の AI採点の回とその中身が全員分入る", () => {
    expect(
      includedIds({
        roots: { Exam: ["exam"] },
        optionalItems: ["aiGradingRecords"],
      })
    ).toEqual({
      AiGradingSession: ["colleagueSession", "teacherSession"],
      AiGradingMaterial: ["teacherMaterial"],
      AiGradingQuestion: ["colleagueQuestion", "teacherQuestion"],
      AiGradingRequest: ["colleagueRequest", "teacherRequest"],
      AiGradingJudgment: ["colleagueJudgment", "teacherJudgment"],
      AiGradingConfirmation: ["teacherConfirmation"],
      AiGradingConfirmationOption: ["teacherOption"],
      AiGradingConfirmationMember: ["teacherMember"],
    })
  })

  it("採点と答案を外すと、受験生を指す判定と確認に出した答案だけが外れる", () => {
    const included = includedIds({
      roots: { Exam: ["exam"] },
      includeAnswers: false,
      optionalItems: ["aiGradingRecords"],
    })
    expect(included.AiGradingJudgment).toEqual([])
    expect(included.AiGradingConfirmationMember).toEqual([])
    expect(included.AiGradingQuestion).toEqual([
      "colleagueQuestion",
      "teacherQuestion",
    ])
    expect(included.AiGradingConfirmation).toEqual(["teacherConfirmation"])
  })

  it("本人分だけにすると、他の教員の回とその中身が外れる", () => {
    expect(
      includedIds({
        roots: { Exam: ["exam"] },
        scoring: { kind: "self", userId: "teacher" },
        optionalItems: ["aiGradingRecords"],
      })
    ).toEqual({
      AiGradingSession: ["teacherSession"],
      AiGradingMaterial: ["teacherMaterial"],
      AiGradingQuestion: ["teacherQuestion"],
      AiGradingRequest: ["teacherRequest"],
      AiGradingJudgment: ["teacherJudgment"],
      AiGradingConfirmation: ["teacherConfirmation"],
      AiGradingConfirmationOption: ["teacherOption"],
      AiGradingConfirmationMember: ["teacherMember"],
    })
  })
})

describe("AI採点の記録の「別で追加」での振り直し", () => {
  it("試験を振り直すと、AI採点の記録も振り直る（利用者と生徒は振り直さない）", () => {
    const idMap = renumberSeparateRows(
      [...tableRows].map(([table, rowsById]) => ({
        table,
        columns: [],
        rows: [...rowsById.values()],
      }))
    )
    for (const table of AI_TABLES) {
      expect(Object.keys(idMap[table] ?? {}).sort(), table).toEqual(
        Object.keys(SYNTHETIC_ROWS[table]).sort()
      )
    }
    expect(idMap.User).toBeUndefined()
    expect(idMap.Student).toBeUndefined()
  })
})
