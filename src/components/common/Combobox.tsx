"use client"

import { CheckIcon, ChevronsUpDownIcon, SearchIcon } from "lucide-react"
import { type KeyboardEvent, useMemo, useState } from "react"
import {
  Autocomplete,
  Dialog,
  Header,
  type Key,
  ListBox,
  ListBoxItem,
  ListBoxSection,
  TextField,
} from "react-aria-components"

import { Button } from "@/components/ui/button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import { Popover, PopoverTrigger } from "@/components/ui/popover"
import { cn } from "@/lib/utils"

import { filterByKeywords, useSearchableOptions } from "./comboboxSearch"

/** 選択肢1つ。`value` は id、探すときは `label` と `keywords` だけを見る */
export interface ComboboxOption {
  value: string
  label: string
  /** 表示はしないが打てば引っかかる語（生徒なら番号・カナ、試験なら日付など） */
  keywords?: string[]
  /** 見せはするが選ばせない（他で使用済みなど、選べない理由を label に添える） */
  disabled?: boolean
  /**
   * 見出しを付けてまとめる（例「この試験」「共通」）。同じ見出しの選択肢は、その見出しが
   * 最初に出た位置にまとめて並べる。どの選択肢にも無ければ見出しを出さない
   */
  group?: string
}

/** 日本語入力の変換中のキー（Safari は keyCode 229 だけを立てる） */
export const isComposingKey = (event: KeyboardEvent): boolean =>
  event.nativeEvent.isComposing || event.keyCode === 229

/**
 * Ctrl+N / Ctrl+P で行を移るときに、代わりに送る矢印キー（Emacs 流の次・前）。
 * 他の修飾キーを伴うときは送らない
 */
const arrowKeyForControlKey = (event: KeyboardEvent): string | null => {
  if (!event.ctrlKey || event.altKey || event.metaKey || event.shiftKey)
    return null
  const pressedKey = event.key.toLowerCase()
  if (pressedKey === "n") return "ArrowDown"
  if (pressedKey === "p") return "ArrowUp"
  return null
}

/** 一覧の1行の見た目のうち、今いる行の強調を除いたもの（Combobox と ComboboxCheckList で揃える） */
export const comboboxItemBaseClassName =
  "relative flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-hidden select-none data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0"

/** 一覧の1行の見た目。今いる行は一覧のフォーカスで強調する */
export const comboboxItemClassName = cn(
  comboboxItemBaseClassName,
  "data-focused:bg-muted data-focused:text-foreground"
)

/**
 * Autocomplete の中に置く絞り込み欄。打った語で、同じ Autocomplete の中の一覧を絞り込む。
 * Ctrl+N / Ctrl+P は ↓ / ↑ と同じに行を移る（矢印キーを入力欄へ送り直し、Autocomplete の
 * 行の移動に任せる）。日本語入力の変換中は送らない
 */
export function ComboboxSearchInput({
  placeholder,
  autoFocus,
}: {
  placeholder: string
  autoFocus?: boolean
}) {
  const handleKeyDownCapture = (event: KeyboardEvent<HTMLDivElement>) => {
    if (isComposingKey(event)) return
    const arrowKey = arrowKeyForControlKey(event)
    if (!arrowKey) return
    // 元のキーは入力欄にも一覧にも渡さない（macOS の入力欄の、カーソルを動かす既定の動きも止める）
    event.preventDefault()
    event.stopPropagation()
    event.target.dispatchEvent(
      new globalThis.KeyboardEvent("keydown", {
        key: arrowKey,
        code: arrowKey,
        bubbles: true,
        cancelable: true,
      })
    )
  }

  return (
    <div className="p-1 pb-0" onKeyDownCapture={handleKeyDownCapture}>
      <TextField aria-label={placeholder}>
        <InputGroup className="h-8 rounded-lg border-input/30 bg-input/30 shadow-none">
          <InputGroupInput placeholder={placeholder} autoFocus={autoFocus} />
          <InputGroupAddon>
            <SearchIcon className="size-4 shrink-0 opacity-50" />
          </InputGroupAddon>
        </InputGroup>
      </TextField>
    </div>
  )
}

/**
 * 選択肢の id から絞り込み用の語を引いて、Autocomplete に渡す絞り込みを作る。
 * 一覧の項目の id は選択肢の value なので、id（= value）の文字列そのものは見ない
 */
export function useComboboxFilter(
  searchableOptions: readonly {
    option: ComboboxOption
    searchKeywords: string[]
  }[]
) {
  return useMemo(() => {
    const searchKeywordsByValue = new Map(
      searchableOptions.map(({ option, searchKeywords }) => [
        option.value,
        searchKeywords,
      ])
    )
    return (_textValue: string, search: string, node: { key: Key }) =>
      filterByKeywords(
        String(node.key),
        search,
        searchKeywordsByValue.get(String(node.key))
      ) > 0
  }, [searchableOptions])
}

/** 見出しごとの選択肢の並び（見出しは最初に出た順） */
function groupByHeading<TEntry extends { option: ComboboxOption }>(
  entries: readonly TEntry[]
): { heading: string; entries: TEntry[] }[] {
  const groups = new Map<string, TEntry[]>()
  entries.forEach((entry) => {
    const heading = entry.option.group ?? ""
    groups.set(heading, [...(groups.get(heading) ?? []), entry])
  })
  return [...groups].map(([heading, groupEntries]) => ({
    heading,
    entries: groupEntries,
  }))
}

interface ComboboxProps {
  options: ComboboxOption[]
  /** 選んでいる選択肢の value。未選択は空文字 */
  value: string
  onValueChange: (value: string) => void
  /** 未選択のときにボタンに出す文言 */
  placeholder: string
  /** 絞り込み欄の placeholder */
  searchPlaceholder: string
  /** 絞り込んで1件も残らないときの文言 */
  emptyText: string
  disabled?: boolean
  /** ボタンの見た目（幅・高さ・文字の大きさ） */
  className?: string
  id?: string
  "aria-label"?: string
}

/**
 * 件数の多い選択肢から、打って絞り込んで1つ選ぶ部品（Popover + react-aria の Autocomplete と ListBox）。
 *
 * - キーボードだけで、開く（Enter/Space）・打つ・選ぶ（↑↓ か Ctrl+N/Ctrl+P と Enter）・閉じる（Esc）ができる
 * - 開いたときは選択中の行（未選択なら先頭の行）が今いる行になる
 * - 閉じるとフォーカスはボタンへ戻る
 * - 日本語入力の変換中の Enter では選ばない。変換中の Esc でも閉じない
 *   （Autocomplete は isComposing を見て止める。Safari の keyCode 229 はここで止める）
 */
export function Combobox({
  options,
  value,
  onValueChange,
  placeholder,
  searchPlaceholder,
  emptyText,
  disabled,
  className,
  id,
  "aria-label": ariaLabel,
}: ComboboxProps) {
  const [open, setOpen] = useState(false)

  const selectedOption = options.find((option) => option.value === value)

  const searchableOptions = useSearchableOptions(options)
  const filterOption = useComboboxFilter(searchableOptions)
  const hasGroups = options.some((option) => option.group !== undefined)

  const selectKey = (selectedKey: Key | undefined) => {
    // 選択中の行をもう一度選ぶと選択が外れた形で届く。そのときも選び直したものとして扱う
    onValueChange(selectedKey === undefined ? value : String(selectedKey))
    setOpen(false)
  }

  const renderOption = ({ option }: (typeof searchableOptions)[number]) => (
    <ListBoxItem
      key={option.value}
      id={option.value}
      textValue={option.label}
      isDisabled={option.disabled}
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
  )

  return (
    <PopoverTrigger isOpen={open} onOpenChange={setOpen}>
      <Button
        id={id}
        variant="outline"
        aria-label={ariaLabel}
        isDisabled={disabled}
        className={cn("justify-between font-normal", className)}
      >
        <span
          className={cn("truncate", !selectedOption && "text-muted-foreground")}
        >
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronsUpDownIcon className="opacity-50" />
      </Button>
      <Popover
        placement="bottom start"
        className="w-72 min-w-(--trigger-width) gap-0 p-0"
      >
        <Dialog aria-label={ariaLabel ?? placeholder} className="outline-none">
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
            <Autocomplete filter={filterOption}>
              <ComboboxSearchInput placeholder={searchPlaceholder} autoFocus />
              <ListBox
                aria-label={ariaLabel ?? placeholder}
                autoFocus="first"
                selectionMode="single"
                selectedKeys={value ? [value] : []}
                escapeKeyBehavior="none"
                onSelectionChange={(selection) => {
                  if (selection === "all") return
                  const [selectedKey] = selection
                  selectKey(selectedKey)
                }}
                renderEmptyState={() => (
                  <div className="py-6 text-center text-sm">{emptyText}</div>
                )}
                className="max-h-72 scroll-py-1 overflow-x-hidden overflow-y-auto p-1 outline-none"
              >
                {hasGroups
                  ? groupByHeading(searchableOptions).map((optionGroup) => (
                      <ListBoxSection
                        key={optionGroup.heading}
                        id={`見出し:${optionGroup.heading}`}
                        className="overflow-hidden"
                      >
                        {optionGroup.heading && (
                          <Header className="px-2 py-1.5 text-xs font-medium text-muted-foreground">
                            {optionGroup.heading}
                          </Header>
                        )}
                        {optionGroup.entries.map(renderOption)}
                      </ListBoxSection>
                    ))
                  : searchableOptions.map(renderOption)}
              </ListBox>
            </Autocomplete>
          </div>
        </Dialog>
      </Popover>
    </PopoverTrigger>
  )
}
