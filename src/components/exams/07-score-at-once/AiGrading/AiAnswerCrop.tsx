"use client"

import { toAppImageUrl } from "@/lib/appImageUrl"
import type { QuestionAnswerRegionRow } from "@/queries/cropRegion"

import CroppedAnswerImage from "../ScoringMain/CroppedAnswerImage"

interface AiAnswerCropProps {
  /** 答案画像（共有フォルダからの相対パス） */
  imagePath: string
  cropRegion: QuestionAnswerRegionRow
  className?: string
}

/** AI採点の確認・一覧で、答案の解答欄だけを見せる（AI に送ったのと同じく少し広めに） */
export function AiAnswerCrop({
  imagePath,
  cropRegion,
  className = "h-auto w-full",
}: AiAnswerCropProps) {
  return (
    <CroppedAnswerImage
      imageUrl={toAppImageUrl(imagePath)}
      cropRegion={cropRegion}
      alt="答案"
      className={className}
      expandMargin={10}
    />
  )
}
