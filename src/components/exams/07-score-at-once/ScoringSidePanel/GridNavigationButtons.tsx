"use client"

import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from "lucide-react"

import { useKeyBindings } from "@/components/exams/07-score-at-once/hooks/useKeyBindings"
import { Button } from "@/components/ui/button"
import { formatKeyForDisplay } from "@/lib/shortcutCatalog"

import { ShortcutTooltip } from "./ShortcutTooltip"

/**
 * WASD 移動のボタン（並びは 左・上・下・右）。
 * direction は移動の向きの名前（押すと onGridNavigation へ渡す）で、キーは commandId の割り当てから引く
 */
const GRID_NAVIGATION_BUTTONS = [
  {
    direction: "a",
    commandId: "navigation.moveLeft",
    label: "左に移動",
    icon: ArrowLeft,
  },
  {
    direction: "w",
    commandId: "navigation.moveUp",
    label: "上に移動",
    icon: ArrowUp,
  },
  {
    direction: "s",
    commandId: "navigation.moveDown",
    label: "下に移動",
    icon: ArrowDown,
  },
  {
    direction: "d",
    commandId: "navigation.moveRight",
    label: "右に移動",
    icon: ArrowRight,
  },
] as const

/** キーボードモードの WASD 移動 */
export function GridNavigationButtons({
  onGridNavigation,
}: {
  onGridNavigation: (direction: string) => void
}) {
  const { keyBindings } = useKeyBindings()
  return (
    <div className="flex items-center justify-center gap-1">
      {GRID_NAVIGATION_BUTTONS.map((navigationButton) => {
        const Icon = navigationButton.icon
        return (
          <ShortcutTooltip
            key={navigationButton.direction}
            description={navigationButton.label}
            keys={[
              formatKeyForDisplay(keyBindings[navigationButton.commandId]),
            ]}
          >
            <Button
              variant="outline"
              size="sm"
              className="h-7 w-8"
              onPress={() => onGridNavigation(navigationButton.direction)}
              aria-label={navigationButton.label}
            >
              <Icon className="h-3.5 w-3.5" />
            </Button>
          </ShortcutTooltip>
        )
      })}
    </div>
  )
}
