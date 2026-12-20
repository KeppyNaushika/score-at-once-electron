"use client"

import {
  BookMarked,
  CircleDollarSign,
  Coins,
  Settings,
  SlidersHorizontal,
} from "lucide-react"
import { useState } from "react"

import { Spinner } from "@/components/ui/spinner"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

import { useAiGradingSettings } from "../hooks/useAiGradingSettings"
import { AiGradingDefaultsTab } from "./AiGradingDefaultsTab"
import { AiGradingSettingsTab } from "./AiGradingSettingsTab"
import { AiPolicyMemoryTab } from "./AiPolicyMemoryTab"
import { AiPricingTab } from "./AiPricingTab"
import { AiTokenUsageTab } from "./AiTokenUsageTab"

const AI_GRADING_TABS = [
  "settings",
  "defaults",
  "policies",
  "pricing",
  "usage",
] as const
type AiGradingTab = (typeof AI_GRADING_TABS)[number]

/** URL のクエリの値をタブにする。知らない値なら「設定」 */
export function parseAiGradingTab(tabQuery: string | null): AiGradingTab {
  return (
    AI_GRADING_TABS.find((aiGradingTab) => aiGradingTab === tabQuery) ??
    "settings"
  )
}

interface AiGradingTabsProps {
  initialTab: AiGradingTab
}

/**
 * 「設定」「既定値」「メモリ」「料金」「使用トークン」のタブ。
 *
 * 機能は同意するまで存在しないものとして扱う（設計 §10-1）。今の利用者の今の同意が
 * 1つも無いうちは「設定」（同意の入口と説明）だけを使え、他のタブは押せない
 */
export function AiGradingTabs({ initialTab }: AiGradingTabsProps) {
  const { hasAnyCurrentConsent, isLoading } = useAiGradingSettings()
  const [chosenTab, setChosenTab] = useState<AiGradingTab>(initialTab)

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Spinner className="size-6 text-muted-foreground" />
      </div>
    )
  }

  const activeTab = hasAnyCurrentConsent ? chosenTab : "settings"

  return (
    <Tabs
      selectedKey={activeTab}
      onSelectionChange={(selectedKey) =>
        setChosenTab(parseAiGradingTab(String(selectedKey)))
      }
      className="space-y-6"
    >
      <TabsList className="w-full">
        <TabsTrigger id="settings" className="gap-2">
          <Settings className="h-4 w-4" />
          設定
        </TabsTrigger>
        <TabsTrigger
          id="defaults"
          className="gap-2"
          isDisabled={!hasAnyCurrentConsent}
        >
          <SlidersHorizontal className="h-4 w-4" />
          既定値
        </TabsTrigger>
        <TabsTrigger
          id="policies"
          className="gap-2"
          isDisabled={!hasAnyCurrentConsent}
        >
          <BookMarked className="h-4 w-4" />
          メモリ
        </TabsTrigger>
        <TabsTrigger
          id="pricing"
          className="gap-2"
          isDisabled={!hasAnyCurrentConsent}
        >
          <CircleDollarSign className="h-4 w-4" />
          料金
        </TabsTrigger>
        <TabsTrigger
          id="usage"
          className="gap-2"
          isDisabled={!hasAnyCurrentConsent}
        >
          <Coins className="h-4 w-4" />
          使用トークン
        </TabsTrigger>
      </TabsList>
      {!hasAnyCurrentConsent && (
        <p className="text-xs text-muted-foreground">
          「既定値」「メモリ」「料金」「使用トークン」は、いずれかの事業者を有効にすると使えます。
        </p>
      )}

      <TabsContent id="settings">
        <AiGradingSettingsTab />
      </TabsContent>
      {hasAnyCurrentConsent && (
        <>
          <TabsContent id="defaults">
            <AiGradingDefaultsTab />
          </TabsContent>
          <TabsContent id="policies">
            <AiPolicyMemoryTab />
          </TabsContent>
          <TabsContent id="pricing">
            <AiPricingTab />
          </TabsContent>
          <TabsContent id="usage">
            <AiTokenUsageTab />
          </TabsContent>
        </>
      )}
    </Tabs>
  )
}
