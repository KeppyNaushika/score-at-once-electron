"use client"

import { CheckIcon, LockIcon } from "lucide-react"
import {
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useRef,
  useState,
} from "react"
import { Autocomplete, ListBox, ListBoxItem } from "react-aria-components"

import { CheckboxWithIndeterminateMinus } from "@/components/common/CheckboxWithIndeterminateMinus"
import { cn } from "@/lib/utils"

import {
  comboboxItemBaseClassName,
  type ComboboxOption,
  ComboboxSearchInput,
  isComposingKey,
  useComboboxFilter,
} from "./Combobox"
import { filterByKeywords, useSearchableOptions } from "./comboboxSearch"

/** チェック一覧の1行。チェックの有無と、行に添える状態を持つ */
export interface ComboboxCheckOption extends ComboboxOption {
  checked: boolean
  /**
   * 行の右に出す状態（「選択中」「含めない」など）。行の読み上げ文にも入るので、
   * チェックの有無はここで言葉にする（行は押すと入れ替える動作だけを持ち、
   * 選択の状態を持たないので、チェックの有無を aria-selected で伝えない）
   */
  statusText?: string
  /** 入れ替えられない理由。鍵と一緒に出し、選んでもチェックは変わらない */
  lockedReason?: string
  /** 外したものとして、薄く打ち消し線で残す */
  isStruckOut?: boolean
  /** 赤枠で囲む。文言は読み上げにだけ添える（例「外すと一緒に外れます」） */
  warningText?: string
  /**
   * 行の右端に赤字で出す文言（例「3件の選択を解除」）。出している間、statusText は
   * 見た目だけ隠す（同じ場所に重ねるので行の大きさは変わらない。読み上げには両方入る）
   */
  impactText?: string
  /** 赤字の補足（理由など）。title と読み上げに添える */
  impactDescription?: string
}

interface ComboboxCheckListProps {
  /** 並べる行（並び順は呼び出し側が決める） */
  options: readonly ComboboxCheckOption[]
  /** 行を選んだ（クリック・Enter・Space）。外せない行・選べない行では呼ばない */
  onCheckedChange: (value: string, checked: boolean) => void
  /**
   * 今いる行（マウスを当てた・↑↓ で来た）が変わった。マウスもフォーカスも一覧から
   * 離れたとき・絞り込みを打ったときは null。絞り込んだときに一覧が先頭へ
   * 寄せた行は知らせない
   */
  onActiveValueChange?: (value: string | null) => void
  searchPlaceholder: string
  emptyText: string
  /** 一覧（listbox）と検索欄の名前 */
  "aria-label": string
  className?: string
  /** 一覧の高さ（既定は h-48。中でスクロールする） */
  listClassName?: string
  /** 一覧の上（検索欄の上）の見出しの行に、全選択のチェックボックスと並べて出すもの */
  header?: ReactNode
  /**
   * 見出しの全選択で、今一覧に出ている行（絞り込んでいれば絞った行）にまとめてチェックを
   * 当てる。渡すと全選択のチェックボックスを出す。外せない行・選べない行は渡さない
   */
  onCheckedChangeMany?: (values: string[], checked: boolean) => void
  /** 全選択のチェックボックスの名前（例「表示中の生徒を全て選ぶ」） */
  selectAllLabel?: string
}

/** 行を移るキー（↑↓・Home・End・PageUp・PageDown） */
const isNavigationKey = (event: KeyboardEvent): boolean =>
  ["ArrowDown", "ArrowUp", "Home", "End", "PageUp", "PageDown"].includes(
    event.key
  )

/** イベントの元になった行の value（行の外なら null） */
const optionValueOf = (target: EventTarget | null): string | null =>
  target instanceof Element
    ? (target
        .closest("[data-check-option-value]")
        ?.getAttribute("data-check-option-value") ?? null)
    : null

/**
 * 開いたままのチェック一覧（react-aria の Autocomplete と ListBox）。複数を選ぶ。
 *
 * - 行そのものを選ぶ（クリック・↑↓ と Enter）とチェックが入れ替わる。行の中に操作できる
 *   部品は置かない（チェックの印は見た目だけ）
 * - Space は検索欄が空のときだけ入れ替えに使う（打った語の区切りの空白は奪わない）
 * - 検索欄にフォーカスを置いたまま ↑↓（Ctrl+N/Ctrl+P も同じ）で行を移れる。絞り込みは Combobox と同じ規則
 * - 日本語入力の変換中の Enter・Space では入れ替えない
 * - 検索欄で ↑↓ を押すか行にマウスを当てるまで、今いる行を持たない（開いた直後に
 *   先頭の行を選ばない。外側がスクロールしない）。一覧から離れると今いる行は知らせ直す
 */
export function ComboboxCheckList({
  options,
  onCheckedChange,
  onActiveValueChange,
  searchPlaceholder,
  emptyText,
  "aria-label": ariaLabel,
  className,
  listClassName,
  header,
  onCheckedChangeMany,
  selectAllLabel,
}: ComboboxCheckListProps) {
  const [search, setSearch] = useState("")
  const searchableOptions = useSearchableOptions(options)
  const filterOption = useComboboxFilter(searchableOptions)
  // 一覧に出ている行。一覧と同じ絞り込みの関数で求めるので、表示と食い違わない
  const visibleOptions = searchableOptions
    .filter(
      ({ option, searchKeywords }) =>
        search === "" ||
        filterByKeywords(option.value, search, searchKeywords) > 0
    )
    .map(({ option }) => option)
  // 全選択が効く行
  const visibleToggleableOptions = visibleOptions.filter(
    (option) => !option.disabled && !option.lockedReason
  )
  const checkedVisibleCount = visibleToggleableOptions.filter(
    (option) => option.checked
  ).length
  const isAllVisibleChecked =
    checkedVisibleCount > 0 &&
    checkedVisibleCount === visibleToggleableOptions.length
  const isSomeVisibleChecked = checkedVisibleCount > 0 && !isAllVisibleChecked
  /**
   * 今いる行の強調。react-aria の一覧のフォーカスは、マウスが離れても・Tab で外へ出た
   * あとに当てても今いる行と揃わないので、強調は今いる行から描く
   */
  const [highlightedValue, setHighlightedValue] = useState<string | null>(null)
  // 以下はイベントの中でだけ読み書きする（描画には使わない）
  const isPointerInsideRef = useRef(false)
  const isFocusInsideRef = useRef(false)
  /** 一覧の中で今いる行（↑↓ やマウスで来た行）の value */
  const activeValueRef = useRef<string | null>(null)
  /** 直前の keydown が行を移るキーか（行の移動はそのあとの描画で届く） */
  const isKeyNavigationRef = useRef(false)
  const reportedValueRef = useRef<string | null>(null)

  const reportActiveValue = (value: string | null) => {
    if (reportedValueRef.current === value) return
    reportedValueRef.current = value
    onActiveValueChange?.(value)
  }

  const setActiveValue = (value: string | null) => {
    activeValueRef.current = value
    setHighlightedValue(value)
  }

  /** 今いる行。絞り込みで隠れた行は今いる行にしない */
  const visibleActiveValue = () =>
    visibleOptions.some((option) => option.value === activeValueRef.current)
      ? activeValueRef.current
      : null

  const toggleOption = (value: string) => {
    const option = options.find((candidate) => candidate.value === value)
    if (!option || option.disabled || option.lockedReason) return
    onCheckedChange(option.value, !option.checked)
  }

  const handleKeyDownCapture = (event: KeyboardEvent<HTMLDivElement>) => {
    const isComposing = isComposingKey(event)
    isKeyNavigationRef.current = !isComposing && isNavigationKey(event)
    // 端で押して行が動かないときも、今の行を「↑↓ で来た行」として知らせる（動けば
    // 続くフォーカスの移動が移った先で上書きする）
    if (isKeyNavigationRef.current) reportActiveValue(visibleActiveValue())
    // 変換を確定する Enter で入れ替えない（Safari の keyCode 229 はここで止める）
    if (event.key === "Enter" && isComposing) {
      event.stopPropagation()
      return
    }
    const activeValue = visibleActiveValue()
    // Enter は今いる行（強調している行）を入れ替える。react-aria の一覧のフォーカスは
    // マウスを当てた行へ移らないことがあるので、一覧には渡さない
    if (event.key === "Enter") {
      if (!activeValue) return
      event.preventDefault()
      event.stopPropagation()
      toggleOption(activeValue)
      return
    }
    if (event.key !== " " || search !== "" || isComposing) return
    event.preventDefault()
    if (activeValue) toggleOption(activeValue)
  }

  const handleFocus = (event: FocusEvent<HTMLDivElement>) => {
    // 検索欄に本当にフォーカスが入ったとき（行の「今いる行」の移動は仮想のフォーカスで届く）
    if (event.nativeEvent.isTrusted) {
      isFocusInsideRef.current = true
      return
    }
    const focusedValue = optionValueOf(event.target)
    if (!focusedValue) return
    setActiveValue(focusedValue)
    // ↑↓ で来た行だけを知らせる（絞り込んだときに一覧が先頭へ寄せた行は利用者が選んだ
    // 「今いる行」ではない）。マウスで来た行は onPointerMove が知らせる
    if (isKeyNavigationRef.current) reportActiveValue(focusedValue)
  }

  const handleBlur = (event: FocusEvent<HTMLDivElement>) => {
    // 行の間の仮想のフォーカスの移動は、一覧から離れたことにしない
    if (!event.nativeEvent.isTrusted) return
    if (event.currentTarget.contains(event.relatedTarget)) return
    isFocusInsideRef.current = false
    if (isPointerInsideRef.current) return
    setActiveValue(null)
    reportActiveValue(null)
  }

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    // 行の上にいるときだけ、その行を今いる行として知らせる（行の間・検索欄では変えない）
    const hoveredValue = optionValueOf(event.target)
    if (!hoveredValue) return
    setActiveValue(hoveredValue)
    reportActiveValue(hoveredValue)
  }

  return (
    <div className={cn("space-y-1", className)}>
      {(header !== undefined || onCheckedChangeMany) && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {onCheckedChangeMany && (
            <CheckboxWithIndeterminateMinus
              aria-label={selectAllLabel}
              isSelected={isAllVisibleChecked}
              isIndeterminate={isSomeVisibleChecked}
              isDisabled={visibleToggleableOptions.length === 0}
              onChange={() => {
                // 全部入っていれば全部外す。一部・何も無いときは全部入れる
                const isChecking = !isAllVisibleChecked
                onCheckedChangeMany(
                  visibleToggleableOptions
                    .filter((option) => option.checked !== isChecking)
                    .map((option) => option.value),
                  isChecking
                )
              }}
            />
          )}
          {header}
        </div>
      )}
      <div
        className="flex flex-col overflow-hidden rounded-md border bg-background p-1"
        onKeyDownCapture={handleKeyDownCapture}
        onFocus={handleFocus}
        onBlur={handleBlur}
        onPointerEnter={() => {
          isPointerInsideRef.current = true
        }}
        onPointerMove={handlePointerMove}
        onPointerLeave={() => {
          isPointerInsideRef.current = false
          if (isFocusInsideRef.current) return
          setActiveValue(null)
          reportActiveValue(null)
        }}
      >
        <Autocomplete
          filter={filterOption}
          inputValue={search}
          onInputChange={(nextSearch) => {
            setSearch(nextSearch)
            // 絞り込むと今いる行が隠れうるので、↑↓ かマウスで選び直すまで知らせない。
            // 今いる行そのものは残す（一覧は絞り込んだ先頭の行へフォーカスを寄せるが、
            // 先頭の行が変わらなければフォーカスの移動は届かない）。隠れた行は使うときに外す
            reportActiveValue(null)
          }}
        >
          <ComboboxSearchInput placeholder={searchPlaceholder} />
          <ListBox
            aria-label={ariaLabel}
            shouldFocusOnHover
            onAction={(key) => toggleOption(String(key))}
            renderEmptyState={() => (
              <div className="py-6 text-center text-sm">{emptyText}</div>
            )}
            className={cn(
              "h-48 scroll-py-1 overflow-x-hidden overflow-y-auto outline-none",
              listClassName
            )}
          >
            {searchableOptions.map(({ option }) => (
              <ListBoxItem
                key={option.value}
                id={option.value}
                textValue={option.label}
                isDisabled={option.disabled}
                data-check-option-value={option.value}
                data-active={option.value === highlightedValue || undefined}
                className={cn(
                  comboboxItemBaseClassName,
                  "data-active:bg-muted data-active:text-foreground",
                  option.warningText !== undefined &&
                    "ring-1 ring-destructive ring-inset",
                  option.isStruckOut &&
                    "bg-amber-50 text-amber-800 dark:bg-amber-950/20 dark:text-amber-300"
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "flex size-4 shrink-0 items-center justify-center rounded-[4px] border border-input",
                    option.checked &&
                      "border-primary bg-primary text-primary-foreground",
                    option.lockedReason && "opacity-60"
                  )}
                >
                  {option.checked && (
                    <CheckIcon className="size-3.5 text-primary-foreground" />
                  )}
                </span>
                <span
                  className={cn(
                    "min-w-0 flex-1 truncate",
                    option.isStruckOut &&
                      "text-amber-700/60 line-through dark:text-amber-300/60"
                  )}
                >
                  {option.label}
                </span>
                {(option.statusText || option.impactText) && (
                  // 状態と赤字を同じ升目に重ねる。赤字が出ても行の高さは変わらず、並びもずれない
                  <span className="grid shrink-0 text-right text-xs font-medium whitespace-nowrap">
                    {option.statusText && (
                      <span
                        className={cn(
                          "col-start-1 row-start-1",
                          // 見た目だけ隠す（読み上げには残す）
                          option.impactText && "opacity-0"
                        )}
                      >
                        {option.statusText}
                      </span>
                    )}
                    {option.impactText && (
                      <span
                        title={option.impactDescription}
                        className="col-start-1 row-start-1 text-destructive"
                      >
                        {option.impactText}
                      </span>
                    )}
                  </span>
                )}
                {option.impactDescription && (
                  <span className="sr-only">{option.impactDescription}</span>
                )}
                {option.lockedReason && (
                  <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                    <LockIcon aria-hidden className="size-3" />
                    {option.lockedReason}
                  </span>
                )}
                {option.warningText !== undefined && (
                  <span className="sr-only">{option.warningText}</span>
                )}
              </ListBoxItem>
            ))}
          </ListBox>
        </Autocomplete>
      </div>
    </div>
  )
}
