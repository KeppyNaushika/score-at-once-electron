/**
 * 07 の採点画面の純粋関数・画面のテスト用の、合成した行（採点行・答案画像）。
 *
 * 実データは使わない。id は読みやすさのために固定の文字列にする。
 */

import type { QuestionScoreRow } from "@/queries/scoring"
import type { StudentAnswerImageWithExamPageAndStudent } from "@/types/prismaExtensions"

export const CROP_REGION_ID = "crop-region-1"
export const EXAM_PAGE_ID = "exam-page-1"
export const CURRENT_USER_ID = "user-1"
const FIXED_DATE = new Date("2026-10-01T00:00:00.000Z")

export function makeQuestionScore(
  overrides: Partial<QuestionScoreRow> & { examStudentId: string }
): QuestionScoreRow {
  return {
    id: `score-${overrides.examStudentId}`,
    cropRegionId: CROP_REGION_ID,
    partialScore: null,
    status: "correct",
    comment: "",
    userId: CURRENT_USER_ID,
    overridesRubric: false,
    scaleLevelId: null,
    createdAt: FIXED_DATE,
    updatedAt: FIXED_DATE,
    ...overrides,
  }
}

export function makeStudentAnswerImage(
  examStudentId: string,
  lastName = "生徒",
  firstName = examStudentId
): StudentAnswerImageWithExamPageAndStudent {
  return {
    id: `answer-image-${examStudentId}`,
    examPageId: EXAM_PAGE_ID,
    examStudentId,
    imagePath: `answers/${examStudentId}.png`,
    createdAt: FIXED_DATE,
    updatedAt: FIXED_DATE,
    examPage: {
      id: EXAM_PAGE_ID,
      examId: "exam-1",
      pageNumber: 1,
      imagePath: "master/page1.png",
      pageSize: "A4",
      createdAt: FIXED_DATE,
      updatedAt: FIXED_DATE,
    },
    examStudent: {
      id: examStudentId,
      examId: "exam-1",
      studentId: `student-${examStudentId}`,
      status: "present",
      customOrder: null,
      createdAt: FIXED_DATE,
      updatedAt: FIXED_DATE,
      student: {
        id: `student-${examStudentId}`,
        studentNumber: examStudentId,
        lastName,
        firstName,
        lastNameKana: "セイト",
        firstNameKana: "テスト",
        enrollmentYear: null,
        createdAt: FIXED_DATE,
        updatedAt: FIXED_DATE,
      },
    },
  }
}
