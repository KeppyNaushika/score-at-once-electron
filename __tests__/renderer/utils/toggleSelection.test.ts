import { describe, expect, it, vi } from "vitest"

import { selectSingleOption } from "@/lib/toggleSelection"

const PLACEMENTS = ["page-first", "student-first"] as const

describe("selectSingleOption（単一選択の ToggleGroup の選択を選択肢の値で渡す）", () => {
  it("選択肢の key はそのまま渡す", () => {
    const onSelect = vi.fn()
    selectSingleOption(PLACEMENTS, onSelect)(new Set(["student-first"]))
    expect(onSelect).toHaveBeenCalledWith("student-first")
  })

  it("空の選択は捨てる", () => {
    const onSelect = vi.fn()
    selectSingleOption(PLACEMENTS, onSelect)(new Set())
    expect(onSelect).not.toHaveBeenCalled()
  })

  it("選択肢に無い key も捨てる", () => {
    const onSelect = vi.fn()
    selectSingleOption(PLACEMENTS, onSelect)(new Set(["unknown"]))
    expect(onSelect).not.toHaveBeenCalled()
  })
})
