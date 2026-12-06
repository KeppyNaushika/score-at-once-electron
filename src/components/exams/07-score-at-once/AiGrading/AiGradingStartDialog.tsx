"use client"

import { useMutation, useQuery } from "@tanstack/react-query"
import { useRef, useState } from "react"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import type { GradingProviderId } from "@/electron-src/lib/aiGrading/providers/types"
import {
  PARTIAL_SCORE_STEPS,
  type PartialScoreStep,
} from "@/lib/shared/aiGrading/questionGrading"
import {
  aiGradingPoliciesQuery,
  discardAiMaterialImagesMutation,
  startAiGradingMutation,
} from "@/queries/aiGrading"
import { aiGradingSettingsQuery } from "@/queries/aiProvider"
import type { QuestionAnswerRegionRow } from "@/queries/cropRegion"
import type { AiGradingRunMode } from "@/types/aiGrading.types"

import { AiPolicyChecklist } from "./AiPolicyChecklist"
import { AiQuestionImagesField } from "./AiQuestionImagesField"

const PROVIDER_LABELS: Record<GradingProviderId, string> = {
  anthropic: "Anthropic",
  openai: "OpenAI",
}

const EFFORT_LABELS = { low: "低", medium: "中", high: "高" } as const
type Effort = keyof typeof EFFORT_LABELS
const isEffort = (value: string): value is Effort => value in EFFORT_LABELS

interface AiGradingStartDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  examId: string
  /** 選べる設問（並び順） */
  cropRegions: readonly QuestionAnswerRegionRow[]
  /** はじめに選んでおく設問（今開いている設問） */
  initialCropRegionId: string | null
  unlockedProviders: readonly GradingProviderId[]
  /** 始めたあと（回の id） */
  onStarted: (sessionId: string) => void
}

/**
 * AI採点を始めるモーダル（docs/vlm-grading-design.md）。
 * 1. 設問を選ぶ → 2. 資料・採点の方針・気をつけてほしいこと・送り方 → 始める
 */
export function AiGradingStartDialog(props: AiGradingStartDialogProps) {
  const { onOpenChange } = props
  const discardImages = useMutation(discardAiMaterialImagesMutation())
  /** 取り込んだが、まだ回に使っていない資料の画像（閉じたら消す） */
  const unusedImagePaths = useRef<string[]>([])

  const handleOpenChange = (open: boolean) => {
    if (!open && unusedImagePaths.current.length > 0) {
      discardImages.mutate(unusedImagePaths.current)
      unusedImagePaths.current = []
    }
    onOpenChange(open)
  }

  return (
    <Dialog open={props.open} onOpenChange={handleOpenChange}>
      {props.open && (
        <AiGradingStartForm
          {...props}
          onClose={() => handleOpenChange(false)}
          onImageImported={(imagePath) => {
            unusedImagePaths.current = [...unusedImagePaths.current, imagePath]
          }}
          onImagesUsed={(imagePaths) => {
            unusedImagePaths.current = unusedImagePaths.current.filter(
              (imagePath) => !imagePaths.includes(imagePath)
            )
          }}
        />
      )}
    </Dialog>
  )
}

function AiGradingStartForm({
  onClose,
  onImageImported,
  onImagesUsed,
  examId,
  cropRegions,
  initialCropRegionId,
  unlockedProviders,
  onStarted,
}: AiGradingStartDialogProps & {
  onClose: () => void
  onImageImported: (imagePath: string) => void
  onImagesUsed: (imagePaths: readonly string[]) => void
}) {
  const { data: settings } = useQuery(aiGradingSettingsQuery())
  const { data: policies = [] } = useQuery(aiGradingPoliciesQuery())
  const start = useMutation(startAiGradingMutation(examId))

  const [step, setStep] = useState<"questions" | "materials">("questions")
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(initialCropRegionId ? [initialCropRegionId] : [])
  )
  const [includeScored, setIncludeScored] = useState(false)
  /** 設問ごとに変えた部分点の刻み（変えていない設問は「既定値」の刻み） */
  const [stepChoices, setStepChoices] = useState<
    ReadonlyMap<string, PartialScoreStep>
  >(() => new Map())
  const defaultStep = settings?.defaultPartialScoreStep ?? 1
  const stepOf = (cropRegionId: string) =>
    stepChoices.get(cropRegionId) ?? defaultStep
  const [materialPaths, setMaterialPaths] = useState<string[]>([])
  const [selectedPolicyIds, setSelectedPolicyIds] = useState<Set<string>>(
    () => new Set()
  )
  const [notes, setNotes] = useState("")
  const defaultProvider =
    settings && unlockedProviders.includes(settings.defaultProvider)
      ? settings.defaultProvider
      : (unlockedProviders[0] ?? null)
  const [providerChoice, setProviderChoice] =
    useState<GradingProviderId | null>(null)
  const provider = providerChoice ?? defaultProvider
  const [modelChoice, setModelChoice] = useState<string | null>(null)
  const model =
    modelChoice ??
    (provider && settings ? settings.defaultModels[provider] : "")
  const [modeChoice, setModeChoice] = useState<AiGradingRunMode | null>(null)
  const mode = modeChoice ?? settings?.defaultMode ?? "realtime"
  const [effortChoice, setEffortChoice] = useState<Effort | null>(null)
  const effort = effortChoice ?? settings?.defaultEffort ?? "medium"

  const orderedSelectedIds = cropRegions
    .map((cropRegion) => cropRegion.id)
    .filter((cropRegionId) => selectedIds.has(cropRegionId))
  /** 選んだ設問のうち、部分点を付ける方式（正誤方式で配点のある）の設問 */
  const pointQuestions = cropRegions.filter(
    (cropRegion) =>
      selectedIds.has(cropRegion.id) &&
      cropRegion.scoringMethod === "points" &&
      cropRegion.points !== null
  )

  const startGrading = () => {
    if (!provider || model.trim() === "") return
    const policyText = policies
      .filter((policy) => selectedPolicyIds.has(policy.id))
      .map((policy) => `- ${policy.text}`)
      .join("\n")
    start.mutate(
      {
        examId,
        cropRegionIds: orderedSelectedIds,
        partialScoreSteps: Object.fromEntries(
          orderedSelectedIds.map((cropRegionId) => [
            cropRegionId,
            stepOf(cropRegionId),
          ])
        ),
        materialImagePaths: materialPaths,
        notes,
        policyText,
        includeScored,
        allowMethodSuggestion: settings?.allowScoringMethodSuggestions ?? true,
        provider,
        model: model.trim(),
        effort,
        mode,
      },
      {
        onSuccess: ({ sessionId }) => {
          // 回に使った画像は残し、外したもの（取り込んだが使わなかったもの）は閉じるときに消す
          onImagesUsed(materialPaths)
          onStarted(sessionId)
          onClose()
        },
      }
    )
  }

  return (
    <DialogContent
      className="max-h-[90vh] overflow-y-auto sm:max-w-2xl"
      onInteractOutside={(event) => event.preventDefault()}
    >
      <DialogHeader>
        <DialogTitle>AI採点を始める</DialogTitle>
        <DialogDescription>
          {step === "questions"
            ? "AI採点する設問を選んでください。選んだ設問を、1問ずつ順に採点します。"
            : "採点に使う資料とメモリを決めてください。模範解答は、登録済みの画像から選んだ設問の採点領域を切り出して添付します。"}
        </DialogDescription>
      </DialogHeader>

      {step === "questions" ? (
        <div className="space-y-3">
          <ul
            className="grid grid-cols-3 gap-1 sm:grid-cols-4"
            aria-label="AI採点する設問"
          >
            {cropRegions.map((cropRegion) => (
              <li key={cropRegion.id} className="flex items-center gap-2">
                <Checkbox
                  id={`ai-question-${cropRegion.id}`}
                  checked={selectedIds.has(cropRegion.id)}
                  onCheckedChange={(checked) => {
                    const next = new Set(selectedIds)
                    if (checked === true) next.add(cropRegion.id)
                    else next.delete(cropRegion.id)
                    setSelectedIds(next)
                  }}
                />
                <label
                  htmlFor={`ai-question-${cropRegion.id}`}
                  className="text-sm"
                >
                  {cropRegion.label}
                </label>
              </li>
            ))}
          </ul>
          {pointQuestions.length > 0 && (
            <div className="space-y-1">
              <Label>部分点の刻み</Label>
              <ul
                className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3"
                aria-label="部分点の刻み"
              >
                {pointQuestions.map((cropRegion) => (
                  <li key={cropRegion.id} className="flex items-center gap-2">
                    <span className="w-16 text-sm">{cropRegion.label}</span>
                    <Select
                      value={String(stepOf(cropRegion.id))}
                      onValueChange={(value) => {
                        const step = PARTIAL_SCORE_STEPS.find(
                          (candidate) => String(candidate) === value
                        )
                        if (step === undefined) return
                        setStepChoices((prev) =>
                          new Map(prev).set(cropRegion.id, step)
                        )
                      }}
                    >
                      <SelectTrigger
                        size="sm"
                        className="w-24"
                        aria-label={`${cropRegion.label} の部分点の刻み`}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PARTIAL_SCORE_STEPS.map((step) => (
                          <SelectItem key={step} value={String(step)}>
                            {step} 点
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="flex items-center gap-2">
            <Checkbox
              id="ai-include-scored"
              checked={includeScored}
              onCheckedChange={(checked) => setIncludeScored(checked === true)}
            />
            <label htmlFor="ai-include-scored" className="text-sm">
              自分で採点済みの答案も AI採点する
            </label>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          <AiQuestionImagesField
            examId={examId}
            imagePaths={materialPaths}
            onImagePathsChange={setMaterialPaths}
            onImageImported={onImageImported}
          />
          <p className="-mt-3 text-xs text-muted-foreground">
            採点基準書・問題用紙・問題など、模範解答のほかに使ってほしい資料があれば添付してください。添付しなくても採点できます。
          </p>
          <AiPolicyChecklist
            selectedPolicyIds={selectedPolicyIds}
            onSelectedPolicyIdsChange={setSelectedPolicyIds}
          />
          <div className="space-y-1">
            <Label htmlFor="ai-notes">採点で気をつけてほしいこと</Label>
            <Textarea
              id="ai-notes"
              value={notes}
              rows={3}
              onChange={(event) => setNotes(event.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="space-y-1">
              <Label>事業者</Label>
              <Select
                value={provider ?? undefined}
                onValueChange={(value) => {
                  const next = unlockedProviders.find(
                    (unlocked) => unlocked === value
                  )
                  if (next) {
                    setProviderChoice(next)
                    setModelChoice(null)
                  }
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="選んでください" />
                </SelectTrigger>
                <SelectContent>
                  {unlockedProviders.map((unlocked) => (
                    <SelectItem key={unlocked} value={unlocked}>
                      {PROVIDER_LABELS[unlocked]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="ai-model">モデル</Label>
              <Input
                id="ai-model"
                value={model}
                onChange={(event) => setModelChoice(event.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label>推論の手間</Label>
              <Select
                value={effort}
                onValueChange={(value) => {
                  if (isEffort(value)) setEffortChoice(value)
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(EFFORT_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>送り方</Label>
              <Select
                value={mode}
                onValueChange={(value) =>
                  setModeChoice(value === "batch" ? "batch" : "realtime")
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="realtime">すぐに</SelectItem>
                  <SelectItem value="batch">
                    バッチ（安い・時間がかかる）
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          やめる
        </Button>
        {step === "questions" ? (
          <Button
            type="button"
            disabled={selectedIds.size === 0}
            onClick={() => setStep("materials")}
          >
            次へ
          </Button>
        ) : (
          <>
            <Button
              type="button"
              variant="outline"
              onClick={() => setStep("questions")}
            >
              戻る
            </Button>
            <Button
              type="button"
              disabled={!provider || model.trim() === "" || start.isPending}
              onClick={startGrading}
            >
              採点を始める（{orderedSelectedIds.length}問）
            </Button>
          </>
        )}
      </DialogFooter>
    </DialogContent>
  )
}
