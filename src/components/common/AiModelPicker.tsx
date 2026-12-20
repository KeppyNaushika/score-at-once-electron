"use client"

import { CheckIcon, ChevronsUpDownIcon } from "lucide-react"
import { type KeyboardEvent, useState } from "react"
import {
  Autocomplete,
  Dialog,
  type Key,
  ListBox,
  ListBoxItem,
} from "react-aria-components"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Popover, PopoverTrigger } from "@/components/ui/popover"
import type { ProviderModelCatalog } from "@/electron-src/lib/aiGrading/providerCredentialStore"
import type { GradingProviderId } from "@/electron-src/lib/aiGrading/providers/types"
import { cn } from "@/lib/utils"

import {
  comboboxItemClassName,
  type ComboboxOption,
  ComboboxSearchInput,
  isComposingKey,
  useComboboxFilter,
} from "./Combobox"
import { useSearchableOptions } from "./comboboxSearch"

/**
 * モデルの一覧をまだ取得していないときに並べる、組み込みの選択肢（設計 §3-3）。
 * 無い事業者（OpenAI）は自由入力にする。先頭が推奨
 */
const BUILT_IN_MODEL_IDS: Partial<Record<GradingProviderId, string[]>> = {
  anthropic: ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-4-5"],
}

/** 打った id をそのまま使う選択肢の id（モデルの id と重ならない接頭辞） */
/**
 * 「打った id を使う」行の id。打った語は id に混ぜない（react-aria は項目の id が
 * 途中で変わるのを許さず、打つたびに例外になる）。末尾の「:」は実在のモデル id と
 * 重ならないための印
 */
const TYPED_MODEL_ITEM_ID = "custom-model:"

/**
 * 選択肢を組む。取得した一覧があればそれを、無ければ組み込みの一覧を並べる。
 * 今の値が一覧に無ければ先頭に足す（選んでいる値が見えなくならないように）
 */
function buildModelOptions(
  provider: GradingProviderId,
  catalog: ProviderModelCatalog | null,
  value: string
): ComboboxOption[] {
  const listedOptions: ComboboxOption[] = catalog
    ? catalog.models.map((modelInfo) => ({
        value: modelInfo.id,
        label:
          modelInfo.displayName === modelInfo.id
            ? modelInfo.id
            : `${modelInfo.displayName}（${modelInfo.id}）`,
        keywords: [modelInfo.id, modelInfo.displayName],
      }))
    : (BUILT_IN_MODEL_IDS[provider] ?? []).map((modelId) => ({
        value: modelId,
        label: modelId,
        keywords: [modelId],
      }))
  if (
    value === "" ||
    listedOptions.some((modelOption) => modelOption.value === value)
  ) {
    return listedOptions
  }
  return [{ value, label: value, keywords: [value] }, ...listedOptions]
}

interface AiModelPickerProps {
  provider: GradingProviderId
  /** 取得しておいたその事業者のモデルの一覧。まだ取得していなければ null */
  catalog: ProviderModelCatalog | null
  value: string
  /** 選んだ・打ち終えたモデルの id（前後の空白は除いてある。空なら呼ばない） */
  onValueChange: (model: string) => void
  id?: string
  className?: string
}

/**
 * AI採点のモデルを選ぶ部品（「AI採点」の画面の既定値・単価の行の追加と、07 の実行のダイアログが使う）。
 *
 * - 取得した一覧（または組み込みの一覧）から、名前か id を打って絞り込んで選ぶ
 * - 一覧に無い id も、打って「〜を使う」で選べる（新しいモデル・別名を使うため）
 * - 一覧も組み込みの一覧も無い事業者（一覧を取得していない OpenAI）は自由入力で、
 *   入力欄を離れたとき・Enter で確定する
 */
export function AiModelPicker({
  provider,
  catalog,
  value,
  onValueChange,
  id,
  className,
}: AiModelPickerProps) {
  const hasOptions =
    catalog !== null || BUILT_IN_MODEL_IDS[provider] !== undefined
  if (!hasOptions) {
    return (
      <AiModelTextInput
        // 値が外で変わったら入力欄を作り直す（他の画面での変更に追いつく）
        key={value}
        id={id}
        value={value}
        onValueChange={onValueChange}
        className={className}
      />
    )
  }
  return (
    <AiModelCombobox
      options={buildModelOptions(provider, catalog, value)}
      value={value}
      onValueChange={onValueChange}
      id={id}
      className={className}
    />
  )
}

interface AiModelTextInputProps {
  id?: string
  value: string
  onValueChange: (model: string) => void
  className?: string
}

/** 自由入力のモデルの欄。離れたとき・Enter で確定する */
function AiModelTextInput({
  id,
  value,
  onValueChange,
  className,
}: AiModelTextInputProps) {
  const commit = (input: HTMLInputElement) => {
    const trimmedModel = input.value.trim()
    if (trimmedModel === "") {
      input.value = value
      return
    }
    if (trimmedModel !== value) onValueChange(trimmedModel)
  }
  return (
    <Input
      id={id}
      defaultValue={value}
      placeholder="モデルの id"
      onBlur={(event) => commit(event.target)}
      onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key === "Enter") event.currentTarget.blur()
      }}
      className={cn("font-mono", className)}
    />
  )
}

interface AiModelComboboxProps {
  options: ComboboxOption[]
  value: string
  onValueChange: (model: string) => void
  id?: string
  className?: string
}

/**
 * 一覧から選ぶか、打った id をそのまま使う Combobox。
 * 共通の `Combobox` は一覧の外の値を選ばせないので、同じ作り（Popover + Autocomplete・同じ絞り込み）で
 * 「打った id を使う」行だけを足したもの
 */
function AiModelCombobox({
  options,
  value,
  onValueChange,
  id,
  className,
}: AiModelComboboxProps) {
  const [open, setOpen] = useState(false)
  const [searchText, setSearchText] = useState("")
  const searchableOptions = useSearchableOptions(options)
  const filterOption = useComboboxFilter(searchableOptions)
  const typedModelId = searchText.trim()
  const canUseTypedModelId =
    typedModelId !== "" &&
    !options.some((modelOption) => modelOption.value === typedModelId)

  const selectModel = (model: string) => {
    if (model !== value) onValueChange(model)
    setOpen(false)
    setSearchText("")
  }

  const selectKey = (selectedKey: Key | undefined) => {
    // 選択中の行をもう一度選ぶと選択が外れた形で届く。そのときも選び直したものとして扱う
    if (selectedKey === undefined) {
      selectModel(value)
      return
    }
    const selectedItemId = String(selectedKey)
    selectModel(
      selectedItemId === TYPED_MODEL_ITEM_ID ? typedModelId : selectedItemId
    )
  }

  return (
    <PopoverTrigger
      isOpen={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen)
        if (!nextOpen) setSearchText("")
      }}
    >
      <Button
        id={id}
        variant="outline"
        className={cn("justify-between font-mono font-normal", className)}
      >
        <span
          className={cn("truncate", value === "" && "text-muted-foreground")}
        >
          {value === "" ? "モデルを選ぶ" : value}
        </span>
        <ChevronsUpDownIcon className="opacity-50" />
      </Button>
      <Popover
        placement="bottom start"
        className="w-96 min-w-(--trigger-width) gap-0 p-0"
      >
        <Dialog aria-label="モデルを選ぶ" className="outline-none">
          <div
            className="flex flex-col"
            onKeyDownCapture={(event) => {
              // 変換を確定する Enter で選ばず、変換を取り消す Esc で一覧まで閉じない
              if (
                (event.key === "Enter" || event.key === "Escape") &&
                isComposingKey(event)
              )
                event.stopPropagation()
            }}
          >
            <Autocomplete
              inputValue={searchText}
              onInputChange={setSearchText}
              filter={(textValue, search, node) =>
                // 「打った id を使う」行は、打った語そのものなので絞り込まない
                String(node.key) === TYPED_MODEL_ITEM_ID ||
                filterOption(textValue, search, node)
              }
            >
              <ComboboxSearchInput
                placeholder="名前か id で絞り込む・id を打つ"
                autoFocus
              />
              <ListBox
                aria-label="モデル"
                autoFocus="first"
                selectionMode="single"
                selectedKeys={value ? [value] : []}
                escapeKeyBehavior="none"
                onSelectionChange={(selection) => {
                  if (selection === "all") return
                  const [selectedKey] = selection
                  selectKey(selectedKey)
                }}
                className="max-h-72 scroll-py-1 overflow-x-hidden overflow-y-auto p-1 outline-none"
              >
                {canUseTypedModelId && (
                  <ListBoxItem
                    id={TYPED_MODEL_ITEM_ID}
                    textValue={typedModelId}
                    className={comboboxItemClassName}
                  >
                    <span className="truncate">
                      「<span className="font-mono">{typedModelId}</span>
                      」を使う
                    </span>
                  </ListBoxItem>
                )}
                {searchableOptions.map(({ option }) => (
                  <ListBoxItem
                    key={option.value}
                    id={option.value}
                    textValue={option.label}
                    className={comboboxItemClassName}
                  >
                    <CheckIcon
                      className={cn(
                        "size-4",
                        option.value === value ? "opacity-100" : "opacity-0"
                      )}
                    />
                    <span className="truncate">{option.label}</span>
                  </ListBoxItem>
                ))}
              </ListBox>
            </Autocomplete>
          </div>
        </Dialog>
      </Popover>
    </PopoverTrigger>
  )
}
