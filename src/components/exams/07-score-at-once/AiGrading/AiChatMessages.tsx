"use client"

import type { ReactNode } from "react"

import { Message, MessageContent } from "@/components/ai-elements/message"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/components/ui/context-menu"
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

/** 吹き出しの右クリックの項目（「メモリに追加」など） */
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
    <Message from="assistant">
      <MessageContent
        className={cn(
          "rounded-2xl rounded-tl-sm bg-muted px-4 py-3",
          className
        )}
        {...props}
      >
        {children}
      </MessageContent>
      {time && (
        <span className="self-start text-[10px] text-muted-foreground tabular-nums">
          {time}
        </span>
      )}
      {actions}
    </Message>
  )
}

/** 先生の発言の吹き出し（右。自分の発言はアクセントの色）。menu を渡すと右クリックで項目を出す */
export function AiUserMessage({
  children,
  className,
  actions,
  time,
  menu,
  ...props
}: AiChatMessageProps & { menu?: readonly AiChatMenuItem[] }) {
  const content = (
    <MessageContent
      className={cn(
        "group-[.is-user]:rounded-2xl group-[.is-user]:rounded-tr-sm group-[.is-user]:bg-primary group-[.is-user]:text-primary-foreground",
        className
      )}
      {...props}
    >
      {children}
    </MessageContent>
  )
  return (
    <Message from="user">
      {menu && menu.length > 0 ? (
        <ContextMenu>
          <ContextMenuTrigger asChild>{content}</ContextMenuTrigger>
          <ContextMenuContent>
            {menu.map((item) => (
              <ContextMenuItem
                key={item.label}
                disabled={item.disabled}
                onSelect={item.onSelect}
              >
                {item.label}
              </ContextMenuItem>
            ))}
          </ContextMenuContent>
        </ContextMenu>
      ) : (
        content
      )}
      {time && (
        <span className="self-end text-[10px] text-muted-foreground tabular-nums">
          {time}
        </span>
      )}
      {actions}
    </Message>
  )
}
