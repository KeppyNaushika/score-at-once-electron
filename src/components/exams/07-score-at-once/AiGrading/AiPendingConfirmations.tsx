"use client"

import { useState } from "react"

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { QuestionAnswerRegionRow } from "@/queries/cropRegion"
import type { StudentAnswerImageWithExamPageAndStudent } from "@/types/prismaExtensions"

import {
  AiConfirmationBody,
  type ConfirmationAnswerActions,
} from "./AiConfirmationBody"
import { pendingConfirmationsOf } from "./utils/aiConversation"
import type { AiGradingQuestionRow } from "./utils/aiProposals"

interface AiPendingConfirmationsProps extends ConfirmationAnswerActions {
  questions: readonly AiGradingQuestionRow[]
  cropRegionsById: ReadonlyMap<string, QuestionAnswerRegionRow>
  studentAnswerImages: readonly StudentAnswerImageWithExamPageAndStudent[]
  isBusy: boolean
}

/**
 * 答え待ちの確認（入力欄の真上。Claude Code の選択肢と同じく、答える場所はいつも入力欄の位置）。
 * 回の全設問の答えていない確認をタブで並べ（先に詰める論点が先）、答えると次の確認が出る。
 * 入力欄はふさがないので、自由に書いた発言はふつうの発言として送れる
 */
export function AiPendingConfirmations({
  questions,
  cropRegionsById,
  studentAnswerImages,
  isBusy,
  ...actions
}: AiPendingConfirmationsProps) {
  const pending = pendingConfirmationsOf(questions)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  if (pending.length === 0) return null
  // 選んでいた確認に答えたら（一覧から消えたら）、先頭の確認を出す
  const activeId =
    pending.find(({ confirmation }) => confirmation.id === selectedId)
      ?.confirmation.id ?? pending[0].confirmation.id
  const showsQuestionLabel =
    new Set(pending.map(({ question }) => question.id)).size > 1

  return (
    <section
      aria-label="答え待ちの確認"
      className="max-h-[45vh] overflow-y-auto rounded-xl border bg-muted/40 p-3 text-sm"
    >
      <Tabs
        selectedKey={activeId}
        onSelectionChange={(key) => setSelectedId(String(key))}
      >
        <TabsList className="h-auto flex-wrap">
          {pending.map(({ question, confirmation }) => (
            <TabsTrigger key={confirmation.id} id={confirmation.id}>
              {showsQuestionLabel && `${question.cropRegion.label}・`}
              {confirmation.title}
            </TabsTrigger>
          ))}
        </TabsList>
        {pending.map(({ question, confirmation }) => (
          <TabsContent key={confirmation.id} id={confirmation.id}>
            <AiConfirmationBody
              question={question}
              confirmation={confirmation}
              cropRegion={cropRegionsById.get(question.cropRegionId)}
              studentAnswerImages={studentAnswerImages}
              isBusy={isBusy}
              {...actions}
            />
          </TabsContent>
        ))}
      </Tabs>
    </section>
  )
}
