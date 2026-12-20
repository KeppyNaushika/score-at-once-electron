"use client"

import { useState } from "react"

import { useScoringAnonymity } from "@/components/exams/07-score-at-once/anonymity/ScoringAnonymityContext"
import { Button } from "@/components/ui/button"
import type { QuestionAnswerRegionRow } from "@/queries/cropRegion"
import type { StudentAnswerImageWithExamPageAndStudent } from "@/types/prismaExtensions"

import { AiAnswerCrop } from "./AiAnswerCrop"
import { AiAnswerZoomDialog, type ZoomableAnswer } from "./AiAnswerZoomDialog"

interface AiChatAnswerImagesProps {
  /** 見せる答案（AI に送った番号つき。並び順のまま） */
  answers: readonly { examStudentId: string; answerNumber: number | null }[]
  cropRegion: QuestionAnswerRegionRow | undefined
  studentAnswerImages: readonly StudentAnswerImageWithExamPageAndStudent[]
  label: string
}

/**
 * チャットの吹き出しの中に並べる、答案の切り出し。AI が説明で「番号3の答案」と触れた答案を、
 * 同じ番号と生徒の名前を添えて見せる。AI に渡るのは仮の番号と画像だけで、番号を生徒へ戻すのはアプリ
 * （匿名で採点しているときは、一覧と同じ仮の名前にする）。押すと拡大して見られる
 */
export function AiChatAnswerImages({
  answers,
  cropRegion,
  studentAnswerImages,
  label,
}: AiChatAnswerImagesProps) {
  const { isAnonymous, pseudonymOf } = useScoringAnonymity()
  const [zoomIndex, setZoomIndex] = useState<number | null>(null)
  if (!cropRegion || answers.length === 0) return null

  const shown = answers.map((answer) => {
    const answerImage = studentAnswerImages.find(
      (candidate) =>
        candidate.examStudentId === answer.examStudentId &&
        candidate.examPageId === cropRegion.examPageId
    )
    const studentName = answerImage
      ? isAnonymous
        ? pseudonymOf(answer.examStudentId)
        : `${answerImage.examStudent.student.lastName} ${answerImage.examStudent.student.firstName}`
      : ""
    return { ...answer, answerImage, studentName }
  })
  const zoomable: ZoomableAnswer[] = shown.flatMap((answer) =>
    answer.answerImage
      ? [
          {
            examStudentId: answer.examStudentId,
            imagePath: answer.answerImage.imagePath,
            caption: [
              answer.answerNumber === null ? "" : `番号 ${answer.answerNumber}`,
              answer.studentName,
            ]
              .filter(Boolean)
              .join("・"),
          },
        ]
      : []
  )

  return (
    <>
      {/* 多いときは横にスクロールして見る（吹き出しが縦に伸びすぎないように） */}
      <ul className="flex gap-2 overflow-x-auto pb-1" aria-label={label}>
        {shown.map((answer) => (
          <li
            key={answer.examStudentId}
            className="relative w-48 shrink-0 rounded border bg-background p-1"
          >
            {answer.answerNumber !== null && (
              <span className="absolute top-1 left-1 z-10 rounded bg-blue-600 px-1.5 text-xs font-medium text-white">
                {answer.answerNumber}
              </span>
            )}
            {answer.answerImage ? (
              <Button
                variant="ghost"
                className="block h-auto w-full cursor-zoom-in rounded border-0 p-0 font-normal whitespace-normal hover:bg-transparent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                aria-label={`${answer.studentName || "答案"}の答案を拡大`}
                onPress={() =>
                  setZoomIndex(
                    zoomable.findIndex(
                      (candidate) =>
                        candidate.examStudentId === answer.examStudentId
                    )
                  )
                }
              >
                <AiAnswerCrop
                  imagePath={answer.answerImage.imagePath}
                  cropRegion={cropRegion}
                />
              </Button>
            ) : (
              <p className="text-xs text-muted-foreground">
                答案の画像がありません
              </p>
            )}
            {answer.studentName && (
              <p className="truncate pt-0.5 text-xs text-muted-foreground">
                {answer.studentName}
              </p>
            )}
          </li>
        ))}
      </ul>
      <AiAnswerZoomDialog
        answers={zoomable}
        cropRegion={cropRegion}
        index={zoomIndex}
        onIndexChange={setZoomIndex}
      />
    </>
  )
}
