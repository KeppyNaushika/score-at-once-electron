"use client"

import {
  ArrowLeft,
  ArrowRight,
  ChartColumn,
  ChevronDown,
  ClipboardList,
  FileArchive,
  FilePen,
  FileStack,
  FolderInput,
  Layers,
  ListTree,
  LogIn,
  type LucideIcon,
  PencilSparkles,
  School,
  Settings,
  Tag,
  Users,
} from "lucide-react"

import { TooltipTriggerIgnoringRestoredFocus } from "@/components/common/TooltipTriggerIgnoringRestoredFocus"
import { Button } from "@/components/ui/button"
import {
  ContextMenu,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/components/ui/context-menu"
import {
  DropdownMenu,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Tooltip } from "@/components/ui/tooltip"
import {
  type NavigationMenuEntry,
  useNavigationHistory,
} from "@/hooks/useNavigationHistory"
import { cn } from "@/lib/utils"

// AppShell（Navigation.tsx）のセクションアイコンと対応させる
const SECTION_ICONS: Record<string, LucideIcon> = {
  exams: PencilSparkles,
  "answer-sheet-builder": FilePen,
  coursework: ClipboardList,
  grades: ChartColumn,
  "pdf-tools": FileStack,
  students: Users,
  classrooms: School,
  "subtotal-groups": ListTree,
  "score-scales": Layers,
  tags: Tag,
  "data-import": FolderInput,
  "data-export": FileArchive,
  settings: Settings,
  login: LogIn,
}

/**
 * 戻る側（現在より過去・index 小）と進む側（現在より未来・index 大）の履歴。
 * entries は新しい順（index の大きい順）に並ぶので、いずれも現在地に近い順になるよう進む側だけ反転する
 */
function splitEntriesByDirection(entries: NavigationMenuEntry[]) {
  const activeIndex = entries.find((entry) => entry.isActive)?.index ?? -1
  return {
    backEntries: entries.filter((entry) => entry.index < activeIndex),
    forwardEntries: entries
      .filter((entry) => entry.index > activeIndex)
      .reverse(),
  }
}

/** 履歴の1件（右クリックの一覧と ▾ の一覧で同じ見た目にする） */
function HistoryEntryLabel({ entry }: { entry: NavigationMenuEntry }) {
  const SectionIcon = SECTION_ICONS[entry.section]
  return (
    <>
      {SectionIcon && <SectionIcon />}
      <span className="min-w-0 flex-1 truncate">{entry.label}</span>
    </>
  )
}

interface HistoryNavButtonProps {
  direction: "back" | "forward"
  disabled: boolean
  /** この向きの履歴（現在地に近い順） */
  menuEntries: NavigationMenuEntry[]
  onNavigate: () => void
  onSelectEntry: (key: string) => void
}

function HistoryNavButton({
  direction,
  disabled,
  menuEntries,
  onNavigate,
  onSelectEntry,
}: HistoryNavButtonProps) {
  const label = direction === "back" ? "戻る" : "進む"
  const Icon = direction === "back" ? ArrowLeft : ArrowRight

  const navigateButton = (
    <Button
      variant="ghost"
      size="icon"
      className="h-7 w-7"
      isDisabled={disabled}
      aria-label={label}
      onPress={onNavigate}
    >
      <Icon className="h-4 w-4" />
    </Button>
  )

  // 右クリック（と react-aria が拾う長押し・Shift+F10）でもこの向きの履歴を開ける。
  // 知らなくても開けるよう、同じ一覧は横の ▾ のボタンからも開く（HistoryListButton）
  return (
    <ContextMenuTrigger>
      {/* 履歴が無くて押せない間はフォーカスできず、ツールチップの付け先にできない（react-aria が
          警告する）。戻れる・進める履歴が無いことは見れば分かるので、その間は包まない */}
      {disabled ? (
        navigateButton
      ) : (
        <TooltipTriggerIgnoringRestoredFocus>
          {navigateButton}
          <Tooltip>{label}</Tooltip>
        </TooltipTriggerIgnoringRestoredFocus>
      )}
      {menuEntries.length > 0 && (
        <ContextMenu className="max-h-80 w-96 max-w-[90vw] overflow-auto">
          {menuEntries.map((entry) => (
            <ContextMenuItem
              key={entry.key}
              id={entry.key}
              textValue={entry.label}
              onAction={() => onSelectEntry(entry.key)}
            >
              <HistoryEntryLabel entry={entry} />
            </ContextMenuItem>
          ))}
        </ContextMenu>
      )}
    </ContextMenuTrigger>
  )
}

interface HistoryListButtonProps {
  backEntries: NavigationMenuEntry[]
  forwardEntries: NavigationMenuEntry[]
  onSelectEntry: (key: string) => void
}

/**
 * 戻る・進むの履歴をまとめて出す ▾ のボタン。右クリックを知らなくても、タッチでも
 * キーボードでも履歴の一覧を開けるようにする
 */
function HistoryListButton({
  backEntries,
  forwardEntries,
  onSelectEntry,
}: HistoryListButtonProps) {
  const hasEntries = backEntries.length > 0 || forwardEntries.length > 0
  const listButton = (
    <Button
      variant="ghost"
      size="icon"
      className="h-7 w-4"
      isDisabled={!hasEntries}
      aria-label="履歴の一覧"
    >
      <ChevronDown className="h-3 w-3" />
    </Button>
  )

  // 履歴が無い間は押せない（フォーカスできない）ので、ツールチップで包まない（戻る・進むと同じ）
  return (
    <DropdownMenuTrigger>
      {hasEntries ? (
        <TooltipTriggerIgnoringRestoredFocus>
          {listButton}
          <Tooltip>履歴の一覧</Tooltip>
        </TooltipTriggerIgnoringRestoredFocus>
      ) : (
        listButton
      )}
      <DropdownMenu
        placement="bottom start"
        className="max-h-80 w-96 max-w-[90vw] overflow-auto"
      >
        {backEntries.length > 0 && (
          <DropdownMenuGroup>
            <DropdownMenuLabel>戻る</DropdownMenuLabel>
            {backEntries.map((entry) => (
              <DropdownMenuItem
                key={entry.key}
                id={entry.key}
                textValue={entry.label}
                onAction={() => onSelectEntry(entry.key)}
              >
                <HistoryEntryLabel entry={entry} />
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        )}
        {forwardEntries.length > 0 && (
          <DropdownMenuGroup>
            <DropdownMenuLabel>進む</DropdownMenuLabel>
            {forwardEntries.map((entry) => (
              <DropdownMenuItem
                key={entry.key}
                id={entry.key}
                textValue={entry.label}
                onAction={() => onSelectEntry(entry.key)}
              >
                <HistoryEntryLabel entry={entry} />
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        )}
      </DropdownMenu>
    </DropdownMenuTrigger>
  )
}

/**
 * ヘッダーに置くブラウザ的な「戻る/進む」ボタン。押すと1手移動、横の ▾ か右クリックで履歴一覧。
 */
export function HistoryNavButtons({ className }: { className?: string }) {
  const { canGoBack, canGoForward, entries, goBack, goForward, goToEntry } =
    useNavigationHistory()
  const { backEntries, forwardEntries } = splitEntriesByDirection(entries)

  return (
    <div className={cn("flex items-center gap-0.5", className)}>
      <HistoryNavButton
        direction="back"
        disabled={!canGoBack}
        menuEntries={backEntries}
        onNavigate={goBack}
        onSelectEntry={goToEntry}
      />
      <HistoryNavButton
        direction="forward"
        disabled={!canGoForward}
        menuEntries={forwardEntries}
        onNavigate={goForward}
        onSelectEntry={goToEntry}
      />
      <HistoryListButton
        backEntries={backEntries}
        forwardEntries={forwardEntries}
        onSelectEntry={goToEntry}
      />
    </div>
  )
}
