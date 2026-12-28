// @vitest-environment jsdom
/**
 * AI採点モードの AI提案の一覧（`AiProposalView`）
 *
 * - 答案の選択は一覧表示と同じ選択に渡す（右の採点パネルのボタンと採点キーがそのまま効く）
 *
 * 「採点に反映する」は、自分がまだ採点していない答案にだけ AI提案を書く。
 *
 * 実データは使わない。
 */

import "../setup"

import { fireEvent, render, waitFor } from "@testing-library/react"
import type { ReactNode } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { AiMethodSuggestion } from "@/components/exams/07-score-at-once/AiGrading/AiMethodSuggestion"
import { AiProposalView } from "@/components/exams/07-score-at-once/AiGrading/AiProposalView"
import { useContextValue } from "@/components/exams/07-score-at-once/hooks/useContextValue"
import { ShortcutProvider } from "@/components/exams/07-score-at-once/ScoringMain/contexts/ShortcutProvider"
import { CurrentUserProvider } from "@/contexts/CurrentUserContext"
import type { QuestionAnswerRegionRow } from "@/queries/cropRegion"
import type { PublicUser } from "@/queries/user"

import { createQueryWrapper } from "../../helpers/queryWrapper"
import { makeQuestion } from "../aiGrading/helpers/aiQuestionRows"
import {
  CURRENT_USER_ID,
  makeQuestionScore,
  makeStudentAnswerImage,
} from "../helpers/scoringRowFixtures"

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

// 一覧の部品は一覧表示のテストが縛るので、ここでは答案を選ぶボタンだけを並べる
vi.mock(
  "@/components/exams/07-score-at-once/ScoringGrid/AnswerGridView",
  () => ({
    default: ({
      allScoringData,
      onScoringDataSelect,
    }: {
      allScoringData: { id: string }[]
      onScoringDataSelect: (id: string, isSelected: boolean) => void
    }) => (
      <ul>
        {allScoringData.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              onClick={() => onScoringDataSelect(item.id, true)}
            >
              {item.id}
            </button>
          </li>
        ))}
      </ul>
    ),
  })
)

const FIXED_DATE = new Date("2026-12-01T00:00:00.000Z")

const currentUser: PublicUser = {
  id: CURRENT_USER_ID,
  username: "teacher",
  name: "テスト先生",
  role: "teacher",
  passcodeType: null,
  createdAt: FIXED_DATE,
  updatedAt: FIXED_DATE,
}

const QUESTION_REGION: QuestionAnswerRegionRow = {
  id: "crop-region-1",
  examPageId: "exam-page-1",
  label: "1-(1)",
  type: "QUESTION_ANSWER",
  x: 0.1,
  y: 0.1,
  width: 0.5,
  height: 0.2,
  points: 5,
  orderIndex: 0,
  scoringMethod: "points",
  scoreScaleId: null,
  omrRowsUnordered: false,
  createdAt: FIXED_DATE,
  updatedAt: FIXED_DATE,
  examPage: {
    id: "exam-page-1",
    examId: "exam-1",
    pageNumber: 1,
    imagePath: "master/page1.png",
    pageSize: "A4",
    createdAt: FIXED_DATE,
    updatedAt: FIXED_DATE,
  },
  cropSubtotals: [],
}

beforeEach(() => {
  vi.clearAllMocks()
  Object.defineProperty(window, "electronAPI", {
    value: {
      settings: {
        getUserKeyboardShortcuts: vi.fn(async () => ({})),
        setUserKeyboardShortcut: vi.fn(async () => undefined),
        resetUserKeyboardShortcuts: vi.fn(async () => undefined),
      },
      aiGrading: { adopt: vi.fn(async () => undefined) },
    },
    writable: true,
    configurable: true,
  })
})

/** AI採点モードの画面に置く（採点キーの when 句が読む状態） */
function AiMode({ children }: { children: ReactNode }) {
  useContextValue("gradingMode", "ai")
  return children
}

function renderView(
  onSelect: (answerId: string, isSelected: boolean) => void,
  questionScores: Parameters<typeof AiProposalView>[0]["questionScores"] = [],
  question: Parameters<typeof AiProposalView>[0]["question"] = makeQuestion()
) {
  const QueryWrapper = createQueryWrapper()
  return render(
    <QueryWrapper>
      <CurrentUserProvider user={currentUser}>
        <ShortcutProvider>
          <AiMode>
            <AiProposalView
              examId="exam-1"
              currentUserId={CURRENT_USER_ID}
              question={question}
              cropRegion={QUESTION_REGION}
              studentAnswerImages={[
                makeStudentAnswerImage("exam-student-1"),
                makeStudentAnswerImage("exam-student-2"),
              ]}
              questionScores={questionScores}
              display={{
                layoutDirection: "right-down",
                itemsPerLine: [3],
                expandMargin: 0,
                autoScroll: false,
                showStudentNames: false,
                annotationRefreshKey: 0,
              }}
              onOpenConfirmations={vi.fn()}
              selection={{
                selectedIds: new Set(),
                onSelect,
                onReplace: vi.fn(),
              }}
            />
          </AiMode>
        </ShortcutProvider>
      </CurrentUserProvider>
    </QueryWrapper>
  )
}

describe("答案の選択", () => {
  it("答案を選ぶと、一覧表示と同じ選択に渡す", async () => {
    const onSelect = vi.fn()
    const view = renderView(onSelect)

    fireEvent.click(
      await view.findByRole("button", {
        name: "answer-image-exam-student-1",
      })
    )
    expect(onSelect).toHaveBeenCalledWith("answer-image-exam-student-1", true)
  })
})

describe("AI提案の無い設問", () => {
  it("AI採点していない設問でも答案を並べ、AI提案の操作は出さない", async () => {
    const view = renderView(vi.fn(), [], null)
    expect(
      await view.findByRole("button", { name: "answer-image-exam-student-1" })
    ).toBeInTheDocument()
    expect(
      view.getByRole("button", { name: "answer-image-exam-student-2" })
    ).toBeInTheDocument()
    expect(view.queryByRole("button", { name: /AI提案を反映する/ })).toBeNull()
    expect(view.queryByRole("button", { name: "確認で決めた" })).toBeNull()
  })
})

describe("AI提案の反映", () => {
  it("自分がまだ採点していない答案にだけ書く", async () => {
    const view = renderView(vi.fn(), [
      makeQuestionScore({
        examStudentId: "exam-student-2",
        status: "incorrect",
      }),
    ])

    fireEvent.click(
      await view.findByRole("button", {
        name: "自分が未採点の 1件に AI提案を反映する",
      })
    )
    await waitFor(() =>
      expect(window.electronAPI.aiGrading.adopt).toHaveBeenCalledWith({
        questionId: "question-1",
        scores: [
          {
            examStudentId: "exam-student-1",
            status: "correct",
            partialScore: null,
            scaleLevelId: null,
          },
        ],
      })
    )
  })
})

describe("採点方式の変更の提案", () => {
  it("今と違う方式の提案だけを小さな札で出し、閉じたら出さない", async () => {
    const QueryWrapper = createQueryWrapper()
    const suggested = makeQuestion({
      suggestedScoringMethod: "scale",
      suggestionReason: "答え方が数通りに分かれている",
    })
    const view = render(
      <QueryWrapper>
        <AiMethodSuggestion examId="exam-1" question={suggested} />
      </QueryWrapper>
    )
    expect(
      view.getByRole("button", {
        name: "AI が類型方式への変更を提案しています",
      })
    ).toBeInTheDocument()

    view.rerender(
      <QueryWrapper>
        <AiMethodSuggestion
          examId="exam-1"
          question={{ ...suggested, suggestionDismissedAt: new Date() }}
        />
      </QueryWrapper>
    )
    expect(view.queryByRole("button")).toBeNull()
  })
})
