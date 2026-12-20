// @vitest-environment jsdom
/**
 * 窓を閉じてフォーカスがボタンへ戻っただけでは、そのボタンの Tooltip を開かない。
 *
 * Dialog などは閉じるとフォーカスを開いたボタンへ戻す。Tooltip がフォーカスで
 * 開くなら、何もしなければ窓を閉じるたびに Tooltip が出る。
 * 一方で、Tab で移ってきたときは開かないと、キーボードではボタンの意味が分からない。
 *
 * react-aria の Tooltip は、Esc で窓を閉じたあとに戻ったフォーカスでも開く（Esc が
 * キーボード操作なので）。それを止めるのが TooltipTriggerIgnoringRestoredFocus で、
 * 直前の入力を文書全体で覚えて見分ける。`:focus-visible` に頼らないので、jsdom でも確かめられる。
 */

import "@testing-library/jest-dom/vitest"

import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, describe, expect, it } from "vitest"

import { TooltipTriggerIgnoringRestoredFocus } from "@/components/common/TooltipTriggerIgnoringRestoredFocus"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Tooltip } from "@/components/ui/tooltip"

// Tooltip の矢印は ResizeObserver で大きさを測る。jsdom には無い
global.ResizeObserver = class implements ResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

function IconButtonWithDialog() {
  return (
    <>
      <input aria-label="前の欄" />
      <DialogTrigger>
        <TooltipTriggerIgnoringRestoredFocus>
          <Button aria-label="設定を開く">⚙</Button>
          <Tooltip>設定</Tooltip>
        </TooltipTriggerIgnoringRestoredFocus>
        <Dialog>
          <DialogTitle>設定</DialogTitle>
          <DialogDescription>設定の窓</DialogDescription>
        </Dialog>
      </DialogTrigger>
    </>
  )
}

afterEach(cleanup)

describe("窓から戻ったフォーカスでは Tooltip を開かない", () => {
  it("Tab で移ってきたときは開く", async () => {
    const user = userEvent.setup()
    render(<IconButtonWithDialog />)

    await user.click(screen.getByRole("textbox", { name: "前の欄" }))
    await user.tab()

    expect(screen.getByRole("button", { name: "設定を開く" })).toHaveFocus()
    expect(await screen.findByRole("tooltip")).toHaveTextContent("設定")
  })

  it("マウスで開いた Dialog を Esc で閉じても開かない", async () => {
    // 開いた Dialog は body の pointer-events を止めるので、その検査を外す
    const user = userEvent.setup({ pointerEventsCheck: 0 })
    render(<IconButtonWithDialog />)
    const trigger = screen.getByRole("button", { name: "設定を開く" })

    await user.click(trigger)
    expect(await screen.findByRole("dialog")).toBeInTheDocument()

    await user.keyboard("{Escape}")

    await waitFor(() => expect(trigger).toHaveFocus())
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument()
  })

  it("キーボードで開いた Dialog を Esc で閉じても開かない", async () => {
    const user = userEvent.setup({ pointerEventsCheck: 0 })
    render(<IconButtonWithDialog />)
    const trigger = screen.getByRole("button", { name: "設定を開く" })

    await user.click(screen.getByRole("textbox", { name: "前の欄" }))
    await user.tab()
    await user.keyboard("{Enter}")
    expect(await screen.findByRole("dialog")).toBeInTheDocument()

    await user.keyboard("{Escape}")

    await waitFor(() => expect(trigger).toHaveFocus())
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument()
  })
})
