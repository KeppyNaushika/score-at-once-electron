"use client"

import {
  ChevronDown,
  Circle,
  Eye,
  Plus,
  RectangleHorizontal,
  Slash,
  Star,
  Type,
} from "lucide-react"

import { TooltipButton } from "@/components/common/TooltipButton"
import { TooltipTriggerIgnoringRestoredFocus } from "@/components/common/TooltipTriggerIgnoringRestoredFocus"
import { useScoringAnonymity } from "@/components/exams/07-score-at-once/anonymity/ScoringAnonymityContext"
import { Button } from "@/components/ui/button"
import {
  ContextMenu,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/components/ui/context-menu"
import {
  DropdownMenu,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Tooltip } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import type { AnnotationWithContext } from "@/types/drawingAnnotation.types"

import type { AnnotationDisplayItem } from "./hooks/useAnnotationBrowser"

// アノテーションタイプのアイコン
function TypeIcon({ type }: { type: string }) {
  switch (type) {
    case "text":
      return <Type className="h-3.5 w-3.5" />
    case "line":
      return <Slash className="h-3.5 w-3.5" />
    case "rectangle":
      return <RectangleHorizontal className="h-3.5 w-3.5" />
    case "ellipse":
      return <Circle className="h-3.5 w-3.5" />
    default:
      return null
  }
}

// アノテーションの説明テキスト
function getDescription(annotation: AnnotationWithContext): string {
  if (annotation.type === "text") {
    const text = annotation.text || ""
    return text.length > 20 ? text.substring(0, 20) + "…" : text || "(空)"
  }
  const typeNames: Record<string, string> = {
    line: "直線",
    rectangle: "長方形",
    ellipse: "楕円",
  }
  return typeNames[annotation.type] || annotation.type
}

// ソース情報（設問 + 生徒）。生徒の呼び方は匿名採点かどうかで変わるので外から受ける
function getSourceInfo(
  annotation: AnnotationWithContext,
  studentLabel: string | null
): string {
  const parts: string[] = []
  if (annotation.questionScore?.cropRegion?.label) {
    parts.push(annotation.questionScore.cropRegion.label)
  }
  if (studentLabel) {
    parts.push(studentLabel)
  }
  return parts.join(" / ") || "—"
}

/** 移動先として選べる1件（同じ手書きの出どころの生徒・設問） */
interface NavigationTarget {
  annotationId: string
  examStudentId: string
  cropRegionId: string
  studentLabel: string
  questionLabel: string
}

/** 移動先の1件の表示（右クリックの一覧と ▾ の一覧で同じ見た目にする） */
function NavigationTargetLabel({
  navigationTarget,
}: {
  navigationTarget: NavigationTarget
}) {
  return (
    <>
      {navigationTarget.studentLabel}
      {navigationTarget.questionLabel && (
        <span className="text-xs text-gray-400">
          {navigationTarget.questionLabel}
        </span>
      )}
    </>
  )
}

/** 手書きの一覧の1行（種類・説明・出どころ・お気に入り・移動・追加） */
export function AnnotationBrowserItem({
  item,
  allAnnotations,
  onToggleFavorite,
  onNavigateTo,
  onAdd,
}: {
  item: AnnotationDisplayItem
  allAnnotations: AnnotationWithContext[]
  onToggleFavorite: (annotationId: string, isFavorite: boolean) => void
  onNavigateTo?: (examStudentId: string, cropRegionId: string) => void
  onAdd: (item: AnnotationDisplayItem) => void
}) {
  const { isAnonymous, pseudonymOf } = useScoringAnonymity()
  /**
   * 手書きの出どころの生徒の呼び方。匿名採点のあいだは仮の名前だけを出す
   * （番号を出すと名簿と突き合わせられる）
   */
  const studentLabelOf = (
    annotation: AnnotationWithContext,
    withStudentNumber: boolean
  ): string | null => {
    const examStudent = annotation.questionScore?.examStudent
    if (!examStudent?.student) return null
    if (isAnonymous) return pseudonymOf(examStudent.id)
    const { student } = examStudent
    const name = `${student.lastName}${student.firstName}`
    return withStudentNumber ? `${student.studentNumber} ${name}` : name
  }

  /** 同じ手書きの出どころ（移動先として選べる生徒・設問）。右クリックと ▾ の一覧で同じものを出す */
  const navigationTargets: NavigationTarget[] = item.allIds.flatMap((id) => {
    const annotation = allAnnotations.find((candidate) => candidate.id === id)
    const examStudentId = annotation?.questionScore?.examStudentId
    const cropRegionId = annotation?.questionScore?.cropRegionId
    if (!annotation || !examStudentId || !cropRegionId) return []
    return [
      {
        annotationId: annotation.id,
        examStudentId,
        cropRegionId,
        studentLabel:
          studentLabelOf(annotation, true) ?? examStudentId.slice(0, 8),
        questionLabel: annotation.questionScore?.cropRegion?.label ?? "",
      },
    ]
  })

  return (
    <div
      key={item.representative.id}
      className="flex items-center gap-2 px-3 py-2 hover:bg-gray-50"
    >
      {/* タイプアイコン */}
      <div className="shrink-0 text-gray-500">
        <TypeIcon type={item.representative.type} />
      </div>

      {/* 説明 + ソース */}
      <div className="min-w-0 flex-1">
        <div className="truncate text-xs font-medium">
          {getDescription(item.representative)}
        </div>
        <div className="truncate text-xs text-gray-400">
          {getSourceInfo(
            item.representative,
            studentLabelOf(item.representative, false)
          )}
        </div>
      </div>

      {/* 色ドット */}
      <div
        className="h-3 w-3 shrink-0 rounded-full border border-gray-200"
        style={{ backgroundColor: item.representative.color }}
      />

      {/* 件数バッジ */}
      {item.count > 1 && (
        <span className="shrink-0 rounded-full bg-gray-200 px-1.5 py-0.5 text-xs text-gray-600">
          ×{item.count}
        </span>
      )}

      {/* 星アイコン */}
      <Button
        variant="ghost"
        size="icon-xs"
        className="shrink-0 text-gray-400 hover:bg-transparent hover:text-yellow-500"
        aria-label={
          item.isFavorite ? "お気に入りから外す" : "お気に入りに入れる"
        }
        aria-pressed={item.isFavorite}
        onPress={() =>
          onToggleFavorite(item.representative.id, item.isFavorite)
        }
      >
        <Star
          className={cn(
            "h-3.5 w-3.5",
            item.isFavorite && "fill-yellow-400 text-yellow-400"
          )}
        />
      </Button>

      {/* 移動ボタン（押す: 代表に移動。同じ手書きが複数あれば、横の ▾ か右クリックで生徒を選ぶ） */}
      {onNavigateTo &&
        item.representative.questionScore?.examStudentId &&
        item.representative.questionScore?.cropRegionId &&
        (item.count > 1 ? (
          <div className="flex shrink-0 items-center">
            <ContextMenuTrigger>
              <TooltipTriggerIgnoringRestoredFocus>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 shrink-0 px-1.5 text-gray-400 hover:text-blue-500"
                  aria-label="この生徒・設問に移動"
                  onPress={() =>
                    onNavigateTo(
                      item.representative.questionScore!.examStudentId!,
                      item.representative.questionScore!.cropRegionId!
                    )
                  }
                >
                  <Eye className="h-3.5 w-3.5" />
                </Button>
                <Tooltip>この生徒・設問に移動</Tooltip>
              </TooltipTriggerIgnoringRestoredFocus>
              <ContextMenu>
                {navigationTargets.map((navigationTarget) => (
                  <ContextMenuItem
                    key={navigationTarget.annotationId}
                    id={navigationTarget.annotationId}
                    textValue={navigationTarget.studentLabel}
                    onAction={() =>
                      onNavigateTo(
                        navigationTarget.examStudentId,
                        navigationTarget.cropRegionId
                      )
                    }
                  >
                    <NavigationTargetLabel
                      navigationTarget={navigationTarget}
                    />
                  </ContextMenuItem>
                ))}
              </ContextMenu>
            </ContextMenuTrigger>
            {/* 右クリックを知らなくても、タッチでもキーボードでも同じ一覧を開けるようにする */}
            <DropdownMenuTrigger>
              <TooltipTriggerIgnoringRestoredFocus>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-6 w-4 shrink-0 text-gray-400 hover:text-blue-500"
                  aria-label="移動先の生徒を選ぶ"
                >
                  <ChevronDown className="h-3 w-3" />
                </Button>
                <Tooltip>移動先の生徒を選ぶ</Tooltip>
              </TooltipTriggerIgnoringRestoredFocus>
              <DropdownMenu placement="bottom end" className="w-auto">
                {navigationTargets.map((navigationTarget) => (
                  <DropdownMenuItem
                    key={navigationTarget.annotationId}
                    id={navigationTarget.annotationId}
                    textValue={navigationTarget.studentLabel}
                    onAction={() =>
                      onNavigateTo(
                        navigationTarget.examStudentId,
                        navigationTarget.cropRegionId
                      )
                    }
                  >
                    <NavigationTargetLabel
                      navigationTarget={navigationTarget}
                    />
                  </DropdownMenuItem>
                ))}
              </DropdownMenu>
            </DropdownMenuTrigger>
          </div>
        ) : (
          <TooltipButton
            label="この生徒・設問に移動"

            variant="ghost"
            size="sm"
            className="h-6 shrink-0 px-1.5 text-gray-400 hover:text-blue-500"
            onPress={() =>
              onNavigateTo(
                item.representative.questionScore!.examStudentId!,
                item.representative.questionScore!.cropRegionId!
              )
            }
          >
            <Eye className="h-3.5 w-3.5" />
          </TooltipButton>
        ))}

      {/* 追加ボタン */}
      <Button
        variant="ghost"
        size="sm"
        className="h-6 shrink-0 px-1.5"
        aria-label="この手書きを今の答案に追加"
        onPress={() => onAdd(item)}
      >
        <Plus className="h-3.5 w-3.5" />
      </Button>
    </div>
  )
}
