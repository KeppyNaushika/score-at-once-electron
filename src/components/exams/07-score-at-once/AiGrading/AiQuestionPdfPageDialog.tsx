"use client"

import Image from "next/image"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

import type { PdfPageChoice } from "./hooks/useQuestionImageIntake"

interface AiQuestionPdfPageDialogProps {
  /** ページを選ぶ PDF。null なら閉じている */
  choice: PdfPageChoice | null
  /** 選んだページ（key）。空ならやめる */
  onChoose: (chosenKeys: ReadonlySet<string>) => void
}

/**
 * PDF から資料にするページを選ぶ（何ページでも）。ページは Tab で移り、Space で選ぶ・外す。
 * 選んだページは、このあと1枚ずつ切り出す
 */
export function AiQuestionPdfPageDialog({
  choice,
  onChoose,
}: AiQuestionPdfPageDialogProps) {
  return (
    <Dialog
      isOpen={choice !== null}
      onOpenChange={(open) => {
        if (!open) onChoose(new Set())
      }}
      className="max-h-[90vh] max-w-3xl overflow-y-auto"
    >
      {choice && (
        <PageChoiceForm
          key={choice.fileName}
          choice={choice}
          onChoose={onChoose}
        />
      )}
    </Dialog>
  )
}

function PageChoiceForm({
  choice,
  onChoose,
}: {
  choice: PdfPageChoice
  onChoose: (chosenKeys: ReadonlySet<string>) => void
}) {
  // 1ページだけの PDF は、はじめから選んでおく
  const [chosenKeys, setChosenKeys] = useState<ReadonlySet<string>>(
    () =>
      new Set(
        choice.pages.length === 1 ? choice.pages.map((page) => page.key) : []
      )
  )
  const toggle = (pageKey: string) =>
    setChosenKeys((prev) => {
      const next = new Set(prev)
      if (next.has(pageKey)) next.delete(pageKey)
      else next.add(pageKey)
      return next
    })

  return (
    <>
      <DialogHeader>
        <DialogTitle>PDF のページを選ぶ（{choice.fileName}）</DialogTitle>
        <DialogDescription>
          資料にするページを選んでください（何ページでも）。選んだページは、このあと1枚ずつ範囲を切り出します。
        </DialogDescription>
      </DialogHeader>
      <ul className="grid grid-cols-3 gap-2" aria-label="PDF のページ">
        {choice.pages.map((page) => {
          const isChosen = chosenKeys.has(page.key)
          return (
            <li key={page.key}>
              <Button
                variant="ghost"
                aria-pressed={isChosen}
                onPress={() => toggle(page.key)}
                className={`block h-auto w-full rounded border-2 p-1 text-xs font-normal whitespace-normal ${
                  isChosen
                    ? "border-blue-600 bg-blue-50 hover:bg-blue-50"
                    : "border-transparent hover:bg-transparent"
                }`}
              >
                <Image
                  src={page.url}
                  alt={page.label}
                  width={200}
                  height={280}
                  unoptimized
                  className="mx-auto h-40 w-auto object-contain"
                />
                <span className="block">
                  {page.label}
                  {isChosen && "（選択中）"}
                </span>
              </Button>
            </li>
          )
        })}
      </ul>
      <DialogFooter>
        <Button variant="outline" onPress={() => onChoose(new Set())}>
          やめる
        </Button>
        <Button
          onPress={() => onChoose(chosenKeys)}
          isDisabled={chosenKeys.size === 0}
        >
          {chosenKeys.size} ページを切り出しへ
        </Button>
      </DialogFooter>
    </>
  )
}
