"use client"

import { BookOpen } from "lucide-react"
import { usePathname } from "next/navigation"
import React, { useState } from "react"

import { HelpContent01Upload } from "@/components/help/page-specific/HelpContent01Upload"
import { HelpContent02Template } from "@/components/help/page-specific/HelpContent02Template"
import { HelpContent03RegionInfo } from "@/components/help/page-specific/HelpContent03RegionInfo"
import { HelpContent04QuestionGroup } from "@/components/help/page-specific/HelpContent04QuestionGroup"
import { HelpContent05Students } from "@/components/help/page-specific/HelpContent05Students"
import { HelpContent06StudentAnswers } from "@/components/help/page-specific/HelpContent06StudentAnswers"
import { HelpContent07Scoring } from "@/components/help/page-specific/HelpContent07Scoring"
import { HelpContent08Finalize } from "@/components/help/page-specific/HelpContent08Finalize"
import { HelpContent09Export } from "@/components/help/page-specific/HelpContent09Export"
import { HelpContentAnswerSheetList } from "@/components/help/page-specific/HelpContentAnswerSheetList"
import { HelpContentClassrooms } from "@/components/help/page-specific/HelpContentClassrooms"
import { HelpContentCourseworkList } from "@/components/help/page-specific/HelpContentCourseworkList"
import { HelpContentExamList } from "@/components/help/page-specific/HelpContentExamList"
import { HelpContentGradeList } from "@/components/help/page-specific/HelpContentGradeList"
import { HelpContentStudents } from "@/components/help/page-specific/HelpContentStudents"
import { HelpContentSubtotalGroups } from "@/components/help/page-specific/HelpContentSubtotalGroups"
import { HelpContentSync } from "@/components/help/page-specific/HelpContentSync"
import { HelpContentWebVersion } from "@/components/help/page-specific/HelpContentWebVersion"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { useIsWebRuntime } from "@/hooks/useIsWebRuntime"
import { examWorkflowSteps } from "@/lib/shared/workflowSteps"

// ページごとのヘルプコンポーネント
const pageHelpComponents: {
  [key: string]: React.ComponentType
} = {
  "01-upload": HelpContent01Upload,
  "02-template": HelpContent02Template,
  "03-region-info": HelpContent03RegionInfo,
  "04-question-group": HelpContent04QuestionGroup,
  "05-students": HelpContent05Students,
  "06-student-answers": HelpContent06StudentAnswers,
  "07-score-at-once": HelpContent07Scoring,
  "08-finalize": HelpContent08Finalize,
  "09-export": HelpContent09Export,
  "subtotal-groups": HelpContentSubtotalGroups,
  classrooms: HelpContentClassrooms,
  students: HelpContentStudents,
  // 4つのトップページ（段階64 で一覧の姿を揃えた側）。**4つとも持たせる**
  // ——「使い方」があったり無かったりすると、無い画面では壊れていると読める
  exams: HelpContentExamList,
  "answer-sheet-builder": HelpContentAnswerSheetList,
  coursework: HelpContentCourseworkList,
  grades: HelpContentGradeList,
  // 同期設定（デスクトップ版だけの画面）
  sync: HelpContentSync,
}

/**
 * web 版で差し替える・足す手引き。設定の画面には、データの置き場所・控え・持ち運びの
 * 手引きを出す（デスクトップ版の設定は見て分かる設定の並びなので手引きを持たない）
 */
const webPageHelpComponents: {
  [key: string]: React.ComponentType
} = {
  settings: HelpContentWebVersion,
}

interface UsePageHelpOptions {
  /**
   * 段のヘッダーに並べる小さい形にする。
   *
   * ヘッダー上段はアイコン（`size-7` ＝ 28px）に高さを合わせてあり、既定の
   * `size="sm"`（32px）を混ぜると行だけが伸びる。文字も周りの `text-xs` に合わせる。
   */
  compact?: boolean
}

/** 現在のページに対応するヘルプコンテンツを全画面モーダルで表示するフック */
export function usePageHelp({ compact = false }: UsePageHelpOptions = {}) {
  const pathname = usePathname()
  const isWebRuntime = useIsWebRuntime()
  const [isOpen, setIsOpen] = useState(false)

  /**
   * 現在のページを特定する。**完全一致だけで引く。**
   *
   * かつては当たらなかったときに部分一致で探していた
   * （`lastSegment.includes(key.split("-")[1])`）。ヘルプが一覧ページにしか無かった
   * うちは表に出なかったが、段のヘッダーが全画面で呼ぶようになった途端、**別の画面の
   * 手引きを出す**ようになった —— 成績の外部成績の段（今は無い）が "scores" で
   * `07-score-at-once` に当たって一括採点の手引きを出す、資料や解答用紙の
   * 02-students / 02-export が試験の 05 や 09 に当たる、など6ページ。
   *
   * **無いなら出さない。** 似たものを出すのは、無いより悪い。
   */
  const getCurrentPageId = () => {
    const pathSegments = pathname.split("/")
    const lastSegment = pathSegments[pathSegments.length - 1]

    // 特別なページパスを処理
    if (pathname.includes("subtotal-groups")) {
      return "subtotal-groups"
    }
    if (pathname.includes("/classrooms") && !pathname.includes("exams")) {
      return "classrooms"
    }
    if (pathname.includes("/students") && !pathname.includes("exams")) {
      return "students"
    }
    // 設定は項目ごとのページ（/settings/<項目>）に分かれる。手引きは設定全体で1つ
    if (pathname.startsWith("/settings")) {
      return "settings"
    }

    const runtimePageIds = Object.keys(
      isWebRuntime
        ? { ...pageHelpComponents, ...webPageHelpComponents }
        : pageHelpComponents
    )
    return runtimePageIds.includes(lastSegment) ? lastSegment : undefined
  }

  const currentPageId = getCurrentPageId()
  const CurrentHelpComponent = currentPageId
    ? ((isWebRuntime ? webPageHelpComponents[currentPageId] : undefined) ??
      pageHelpComponents[currentPageId])
    : null

  // ページタイトルを取得。試験の段は段の一覧（タブと同じ名前）から引く
  const getPageTitle = () => {
    if (!currentPageId) return "ヘルプ"
    const examStep = examWorkflowSteps.find(
      (step) => step.path !== "" && step.id === currentPageId
    )
    if (examStep) return examStep.title
    const sectionTitles: { [key: string]: string } = {
      "subtotal-groups": "小計点グループ管理",
      classrooms: "学級管理",
      students: "生徒管理",
      exams: "試験",
      "answer-sheet-builder": "解答用紙作成",
      coursework: "試験外成績資料",
      grades: "成績算出",
      settings: "設定",
      sync: "同期設定",
    }
    return sectionTitles[currentPageId] ?? "ヘルプ"
  }

  const createHelpButton = () => {
    if (!CurrentHelpComponent) return null

    return (
      <DialogTrigger isOpen={isOpen} onOpenChange={setIsOpen}>
        <Button
          variant="outline"
          size="sm"
          className={
            compact
              ? "h-7 gap-1 px-2 text-xs text-gray-600"
              : "gap-1.5 text-gray-600"
          }
        >
          <BookOpen className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} />
          使い方
        </Button>
        {/* 本体の内側の Dialog 要素は display だけを受け継ぐので、縦並びと高さはここで渡す */}
        <Dialog className="flex h-[92vh] w-[95vw] max-w-350 flex-col gap-0 overflow-hidden border-gray-200 bg-white p-0 *:data-[slot=dialog]:min-h-0 *:data-[slot=dialog]:flex-1 *:data-[slot=dialog]:flex-col sm:max-w-350">
          <DialogHeader className="shrink-0 border-b border-gray-100 px-6 py-4 text-left lg:px-10">
            <DialogTitle className="flex items-center gap-2 text-base font-semibold text-gray-900">
              <BookOpen className="h-4 w-4 text-blue-600" />
              使い方ガイド
            </DialogTitle>
            <DialogDescription className="sr-only">
              {getPageTitle()}の操作方法とヒントを確認できます
            </DialogDescription>
          </DialogHeader>
          <div className="flex-1 overflow-x-hidden overflow-y-auto bg-white">
            <article className="mx-auto w-full max-w-4xl px-6 py-10 sm:px-10 lg:px-14">
              <CurrentHelpComponent />
            </article>
          </div>
        </Dialog>
      </DialogTrigger>
    )
  }

  return {
    helpButton: createHelpButton(),
  }
}
