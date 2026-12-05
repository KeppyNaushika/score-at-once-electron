"use client"

import { useAiGradingSettings } from "@/app/(app)/ai-grading/hooks/useAiGradingSettings"
import { Spinner } from "@/components/ui/spinner"

import { AiGradingDefaultsSection } from "./AiGradingDefaultsSection"

/**
 * 「AI採点」の画面の「既定値」タブ（設計 §9）。
 *
 * 新しい実行に最初から入る値と、AI に許すこと（採点方式の変更の提案）を置く。毎回そのまま効く設定（同時実行数・警告額など）は「設定」タブ。
 * 同意した事業者が1つでもあるときだけ開ける
 */
export function AiGradingDefaultsTab() {
  const { providerStates, settings, isLoading } = useAiGradingSettings()

  if (isLoading || !settings) {
    return (
      <div className="flex items-center justify-center py-12">
        <Spinner className="size-6 text-muted-foreground" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">
        新しく始める AI採点に最初から入る値です。始めるときに変えられます。
      </p>
      <AiGradingDefaultsSection
        settings={settings}
        consentedProviderStates={providerStates.filter(
          (providerState) => providerState.isConsentCurrent
        )}
      />
    </div>
  )
}
