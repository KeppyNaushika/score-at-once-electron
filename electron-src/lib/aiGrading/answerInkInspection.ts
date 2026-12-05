/**
 * 答案画像の測定（朱書きの配置に使う占有グリッド）。外部へは何も送らない。
 */

import prisma from "../prisma/client"
import { measureAnswerInk } from "./answerImage"
import type { ResolveDataPath } from "./gradingRequestFactory"

/**
 * 設問のある答案の占有グリッドを測る（ページの答案画像すべて）。採点項目の助言から
 * 作る朱書きを、手書きに重ねない位置へ置くのに使う（docs/vlm-grading-design.md §9）。
 * 答案画像1枚につき、この設問の枠1つぶんの結果が返る
 */
export async function measureCropRegionInk(
  cropRegionId: string,
  resolveDataPath: ResolveDataPath
) {
  const cropRegion = await prisma.cropRegion.findUnique({
    where: { id: cropRegionId },
    include: { examPage: { include: { studentAnswerImages: true } } },
  })
  if (!cropRegion) throw new Error("設問が見つかりません")
  return measureAnswerInk(
    cropRegion.examPage.studentAnswerImages.map((studentAnswerImage) => ({
      studentAnswerImageId: studentAnswerImage.id,
      imagePath: resolveDataPath(studentAnswerImage.imagePath),
    })),
    [
      {
        cropRegionId: cropRegion.id,
        x: cropRegion.x,
        y: cropRegion.y,
        width: cropRegion.width,
        height: cropRegion.height,
      },
    ],
    { paperSize: cropRegion.examPage.pageSize }
  )
}
