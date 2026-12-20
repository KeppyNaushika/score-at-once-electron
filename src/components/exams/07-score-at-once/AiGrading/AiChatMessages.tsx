"use client"

import { Ellipsis } from "lucide-react"
import type { ReactNode } from "react"
import { Pressable } from "react-aria-components"

import { TooltipTriggerIgnoringRestoredFocus } from "@/components/common/TooltipTriggerIgnoringRestoredFocus"
import { Button } from "@/components/ui/button"
import {
  ContextMenu,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/components/ui/context-menu"
import {
  DropdownMenu,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Message, MessageContent, MessageFooter } from "@/components/ui/message"
import { Tooltip } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

interface AiChatMessageProps {
  children: ReactNode
  className?: string
  "data-testid"?: string
  /** 吹き出しの下に添える操作（「変更」など） */
  actions?: ReactNode
  /** 吹き出しの下に小さく出す時刻（チャットアプリと同じく「14:32」） */
  time?: string
}

/** 吹き出しの操作の項目（「メモリに追加」など。右クリックと「…」のボタンで同じものを出す） */
interface AiChatMenuItem {
  label: string
  onSelect: () => void
  disabled?: boolean
}

/** AI の発言の吹き出し（左。チャットアプリと同じく、相手の発言は灰色） */
export function AiAssistantMessage({
  children,
  className,
  actions,
  time,
  ...props
}: AiChatMessageProps) {
  return (
    <Message align="start">
      <MessageContent className="max-w-[95%] gap-2">
        <div
          className={cn(
            "flex w-fit max-w-full min-w-0 flex-col gap-2 overflow-hidden rounded-2xl rounded-tl-sm bg-muted px-4 py-3",
            className
          )}
          {...props}
        >
          {children}
        </div>
        {time && (
          <MessageFooter className="px-0 text-[10px] font-normal tabular-nums">
            {time}
          </MessageFooter>
        )}
        {actions}
      </MessageContent>
    </Message>
  )
}

/** 先生の発言の吹き出し（右。自分の発言はアクセントの色）。menu を渡すと右クリックと横の「…」のボタンで項目を出す */
export function AiUserMessage({
  children,
  className,
  actions,
  time,
  menu,
  ...props
}: AiChatMessageProps & { menu?: readonly AiChatMenuItem[] }) {
  const bubble = (
    <div
      tabIndex={menu && menu.length > 0 ? -1 : undefined}
      className={cn(
        "flex w-fit max-w-full min-w-0 flex-col gap-2 self-end overflow-hidden rounded-2xl rounded-tr-sm bg-primary px-4 py-3 text-primary-foreground",
        className
      )}
      {...props}
    >
      {children}
    </div>
  )
  return (
    <Message align="end">
      <MessageContent className="max-w-[95%] gap-2">
        {menu && menu.length > 0 ? (
          <div className="flex max-w-full min-w-0 items-start gap-1 self-end">
            {/* 右クリックを知らなくても、タッチでもキーボードでも同じ項目を開けるようにする */}
            <DropdownMenuTrigger>
              <TooltipTriggerIgnoringRestoredFocus>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  className="shrink-0 text-muted-foreground"
                  aria-label="この発言の操作"
                >
                  <Ellipsis />
                </Button>
                <Tooltip>この発言の操作</Tooltip>
              </TooltipTriggerIgnoringRestoredFocus>
              <DropdownMenu placement="bottom end" className="w-auto">
                {menu.map((item) => (
                  <DropdownMenuItem
                    key={item.label}
                    id={item.label}
                    isDisabled={item.disabled}
                    onAction={item.onSelect}
                  >
                    {item.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenu>
            </DropdownMenuTrigger>
            <ContextMenuTrigger>
              {/* 右クリックの起点。Pressable はフォーカスできる子を要るので、吹き出しに
                  tabIndex=-1 を渡す（Tab の止まり先は増やさない） */}
              <Pressable>{bubble}</Pressable>
              <ContextMenu>
                {menu.map((item) => (
                  <ContextMenuItem
                    key={item.label}
                    id={item.label}
                    isDisabled={item.disabled}
                    onAction={item.onSelect}
                  >
                    {item.label}
                  </ContextMenuItem>
                ))}
              </ContextMenu>
            </ContextMenuTrigger>
          </div>
        ) : (
          bubble
        )}
        {time && (
          <MessageFooter className="px-0 text-[10px] font-normal tabular-nums">
            {time}
          </MessageFooter>
        )}
        {actions}
      </MessageContent>
    </Message>
  )
}
