"use client"

import { useMutation, useQuery } from "@tanstack/react-query"
import { Rabbit, RotateCcw, Turtle } from "lucide-react"
import { useCallback } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { ColorPicker } from "@/components/ui/color-picker"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Slider } from "@/components/ui/slider"
import { useCurrentUser } from "@/contexts/CurrentUserContext"
import { useSlidingValue } from "@/hooks/useSlidingValue"
import {
  SCORING_COLOR_PRESETS,
  SCORING_STATUS_ORDER,
  toScoringStatusColors,
  toStatusColorValues,
} from "@/lib/scoringStatusColors"
import { SCORING_STATUS_LABELS } from "@/lib/shared/scoringStatusLabels"
import { parsePreference } from "@/lib/userPreferences"
import { cn } from "@/lib/utils"
import {
  applyUserScoringColorPresetMutation,
  setUserClickScoringActionMutation,
  setUserPreferenceMutation,
  setUserScoringStatusColorMutation,
  userClickScoringActionsQuery,
  userPreferenceQuery,
  userScoringStatusColorsQuery,
} from "@/queries/settings"
import {
  type ClickScoringAction,
  DEFAULT_CLICK_SCORING_CONFIG,
  toClickScoringAction,
  toClickScoringConfig,
} from "@/types/clickScoring.types"
import type { ScoringStatus } from "@/types/scoringStatus.types"

const DEFAULT_SELECTION_BORDER_COLOR = "#F97316"
const SELECTION_BORDER_PRESETS = [
  "#F97316", // オレンジ
  "#3B82F6", // 青
  "#EF4444", // 赤
  "#10B981", // エメラルド
  "#8B5CF6", // バイオレット
  "#F59E0B", // アンバー
]

export function DisplaySettingsSection() {
  const userId = useCurrentUser().id

  // 選択枠色・クリック採点設定は採点画面と同じフックを使う。ここで読み書きすると
  // 採点画面のキャッシュも同時に更新されるので、変更を伝える自作イベントは要らない
  const { data: storedSelectionBorderColor } = useQuery(
    userPreferenceQuery(userId, "selectionBorderColor")
  )
  const { data: storedClickScoringDebounceMs } = useQuery(
    userPreferenceQuery(userId, "clickScoringDebounceMs")
  )
  const setPreference = useMutation(setUserPreferenceMutation(userId))

  // クリック回数ごとの動作は回数ごとに1行。**塊で書かない**（続けて2つ変えると
  // 先の1つが消える）
  const { data: clickScoringConfig = DEFAULT_CLICK_SCORING_CONFIG } = useQuery({
    ...userClickScoringActionsQuery(userId),
    select: toClickScoringConfig,
  })
  const { mutate: setClickAction } = useMutation(
    setUserClickScoringActionMutation(userId)
  )

  const selectionBorderColor =
    parsePreference(
      "selectionBorderColor",
      storedSelectionBorderColor ?? null
    ) ?? DEFAULT_SELECTION_BORDER_COLOR
  const clickScoringDebounceMs = parsePreference(
    "clickScoringDebounceMs",
    storedClickScoringDebounceMs ?? null
  )

  const setClickScoringDebounceMs = (value: number) =>
    setPreference.mutate({ key: "clickScoringDebounceMs", value })

  // つまみを動かしている間は書かず、離したときに1回だけ書く
  const debounceMsSlider = useSlidingValue(
    clickScoringDebounceMs,
    setClickScoringDebounceMs
  )

  // 採点状態色も採点画面と同じキャッシュから読む。土台のプリセットに、個別に上書きした
  // 色（**状態ごとに1行**）を重ねる。1色変えても他の色は書き戻さない
  const { data: colorOverrides } = useQuery(
    userScoringStatusColorsQuery(userId)
  )
  const { mutate: setStatusColor } = useMutation(
    setUserScoringStatusColorMutation(userId)
  )
  const { mutate: applyColorPreset } = useMutation(
    applyUserScoringColorPresetMutation(userId)
  )
  const { data: storedPresetId } = useQuery(
    userPreferenceQuery(userId, "scoringColorPresetId")
  )
  const currentPresetId = parsePreference(
    "scoringColorPresetId",
    storedPresetId ?? null
  )
  const scoringColors = toScoringStatusColors(
    colorOverrides ?? [],
    currentPresetId
  )

  // 選択枠色の変更。途中の色を持つのは ColorPicker の側で、ここへは確定した色だけ来る
  const handleSelectionBorderColorChange = useCallback(
    (color: string) => {
      setPreference.mutate({
        key: "selectionBorderColor",
        value: color.toUpperCase(),
      })
      toast.success("選択枠色が変更されました")
    },
    [setPreference]
  )

  // クリック採点アクション変更
  const handleClickActionChange = useCallback(
    (clickCount: 2 | 3 | 4, action: ClickScoringAction) =>
      setClickAction({ clickCount, action }),
    [setClickAction]
  )

  /**
   * プリセット選択。
   *
   * DB へ渡すのは**プリセットの id だけ**（色の定義はこの画面が持ち、表示のたびに引く）。
   * 選ぶのはまとまりなので、個別の上書きは DB 側で捨てられる。
   */
  const handlePresetSelect = useCallback(
    (presetId: string) => {
      applyColorPreset({ presetId })
      toast.success("カラープリセットが適用されました")
    },
    [applyColorPreset]
  )

  // 個別の色変更。触るのはその状態の行1つだけ（土台のプリセットはそのまま）
  const handleStatusColorChange = useCallback(
    (status: ScoringStatus, type: "bg" | "text" | "icon", color: string) => {
      setStatusColor({
        status,
        colors: toStatusColorValues({
          ...scoringColors[status],
          [type]: color.toUpperCase(),
        }),
      })
    },
    [scoringColors, setStatusColor]
  )

  // リセット
  const handleReset = useCallback(() => {
    handlePresetSelect("default")
  }, [handlePresetSelect])

  const isPresetSelected = (presetId: string) => currentPresetId === presetId

  return (
    <div className="space-y-8">
      {/* クリックで採点 */}
      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold">クリックで採点</h2>
          <p className="text-sm text-muted-foreground">
            一括採点でのマウスクリック操作を設定できます
          </p>
        </div>

        <div className="space-y-3">
          {([2, 3, 4] as const).map((clickCount) => {
            const labels = {
              2: "ダブルクリック",
              3: "トリプルクリック",
              4: "クアトロクリック",
            }
            const actionOptions = [
              { value: "none", label: "なし" },
              { value: "correct", label: "正答" },
              { value: "incorrect", label: "誤答" },
              { value: "partial_modal", label: "部分点入力" },
              { value: "partial", label: "部分点（非推奨）" },
              { value: "pending", label: "保留（非推奨）" },
              { value: "unscored", label: "未採点" },
              { value: "no_answer", label: "無答" },
              { value: "double_mark", label: "Wマーク" },
              { value: "individual", label: "個別表示" },
            ]
            return (
              <div key={clickCount} className="flex items-center gap-3">
                <Label className="w-36 shrink-0 text-sm">
                  {labels[clickCount]}
                </Label>
                <Select
                  value={clickScoringConfig[clickCount]}
                  onChange={(selectedKey) =>
                    handleClickActionChange(
                      clickCount,
                      toClickScoringAction(String(selectedKey))
                    )
                  }
                  aria-label={labels[clickCount]}
                >
                  <SelectTrigger size="sm" className="flex-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {actionOptions.map((actionOption) => (
                      <SelectItem
                        key={actionOption.value}
                        id={actionOption.value}
                      >
                        {actionOption.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )
          })}

          {/* デバウンス時間 */}
          <div className="space-y-1 pt-2">
            <Label className="text-sm">クリック判定の待ち時間</Label>
            <div className="flex items-center gap-2">
              <span className="shrink-0 text-muted-foreground" title="速い">
                <Rabbit className="h-5 w-5" />
              </span>
              <Slider
                {...debounceMsSlider.sliderProps}
                aria-label="クリック判定の待ち時間"
                className="flex-1"
                minValue={100}
                maxValue={800}
                step={50}
              />
              <span className="shrink-0 text-muted-foreground" title="遅い">
                <Turtle className="h-5 w-5" />
              </span>
              <span className="w-14 shrink-0 text-right text-sm text-muted-foreground">
                {debounceMsSlider.shown}ms
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 選択枠の色 */}
      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold">選択枠の色</h2>
          <p className="text-sm text-muted-foreground">
            一括採点における選択答案の枠色を変更できます
          </p>
        </div>

        <div className="flex items-center gap-3">
          {/* プリセット色 */}
          {SELECTION_BORDER_PRESETS.map((color) => (
            <Button
              key={color}
              variant="ghost"
              onPress={() => handleSelectionBorderColorChange(color)}
              aria-pressed={selectionBorderColor === color}
              className={cn(
                "h-8 w-8 rounded-lg border-2 p-0 transition-all hover:scale-105",
                selectionBorderColor === color
                  ? "scale-110 border-gray-800 shadow-md"
                  : "border-gray-200 hover:border-gray-300"
              )}
              style={{ backgroundColor: color }}
              aria-label={`色 ${color}`}
            />
          ))}

          {/* カスタム色ピッカー */}
          <div className="ml-2 flex items-center gap-2">
            <span className="text-sm text-muted-foreground">カスタム:</span>
            <ColorPicker
              value={selectionBorderColor}
              onChange={handleSelectionBorderColorChange}
              className={cn(
                !SELECTION_BORDER_PRESETS.includes(selectionBorderColor) &&
                  "ring-2 ring-gray-400"
              )}
            />
          </div>
        </div>
      </section>

      {/* 採点状態の表示色 */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold">採点状態の表示色</h2>
            <p className="text-sm text-muted-foreground">
              採点パネル・一覧の背景色を変更できます
            </p>
          </div>
          <Button variant="outline" size="sm" onPress={handleReset}>
            <RotateCcw className="mr-2 h-4 w-4" />
            リセット
          </Button>
        </div>

        {/* プリセット選択 */}
        <div className="space-y-2">
          <Label className="text-sm font-medium">
            プリセット
            {/* 土台のプリセットは、個別に色を変えても選ばれたまま */}
            {(colorOverrides?.length ?? 0) > 0 && (
              <span className="ml-2 font-normal text-muted-foreground">
                （一部の状態は個別に変更済み）
              </span>
            )}
          </Label>
          {/* 説明はタッチでも読めるよう、各プリセットの横に1行で出す */}
          <div className="space-y-1.5">
            {SCORING_COLOR_PRESETS.map((preset) => (
              <div key={preset.id} className="flex items-center gap-3">
                <Button
                  variant={isPresetSelected(preset.id) ? "default" : "outline"}
                  aria-pressed={isPresetSelected(preset.id)}
                  size="sm"
                  className="w-28 shrink-0"
                  onPress={() => handlePresetSelect(preset.id)}
                >
                  {preset.name}
                </Button>
                <span className="min-w-0 text-xs text-muted-foreground">
                  {preset.description}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* 個別カスタマイズ */}
        <div className="rounded-lg border p-4">
          <div className="space-y-3">
            {SCORING_STATUS_ORDER.map((status) => {
              const colors = scoringColors[status]
              return (
                <div
                  key={status}
                  className="flex items-center justify-between gap-4"
                >
                  {/* ステータスラベル */}
                  <div className="w-20 text-sm font-medium">
                    {SCORING_STATUS_LABELS[status]}
                  </div>

                  {/* プレビュー */}
                  <div
                    className="flex h-8 w-24 items-center justify-center rounded text-xs font-medium"
                    style={{
                      backgroundColor: colors.bg,
                      color: colors.text,
                    }}
                  >
                    サンプル
                  </div>

                  {/* 色設定 */}
                  <div className="flex items-center gap-4">
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">
                        背景
                      </span>
                      <ColorPicker
                        value={colors.bg}
                        onChange={(c) =>
                          handleStatusColorChange(status, "bg", c)
                        }
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">
                        文字
                      </span>
                      <ColorPicker
                        value={colors.text}
                        onChange={(c) =>
                          handleStatusColorChange(status, "text", c)
                        }
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">
                        アイコン
                      </span>
                      <ColorPicker
                        value={colors.icon}
                        onChange={(c) =>
                          handleStatusColorChange(status, "icon", c)
                        }
                      />
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </section>
    </div>
  )
}
