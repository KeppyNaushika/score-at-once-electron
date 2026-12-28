/**
 * 大問番号の縦の揃えと置き場所の、DB の列・旧形式との読み替え。
 *
 * - DB の列（String）の想定外の値は既定（中央揃え・枠の中）に倒す
 * - 旧形式（`.asb`）の `numberDisplayMode` は、四角 → 上揃え、それ以外 → 中央揃え、
 *   置き場所はどちらも枠の中
 */

import type { AsbDefinition } from "@prisma/client"
import { describe, expect, it } from "vitest"

import { DEFAULT_SETTINGS } from "@/components/answer-sheet-builder/constants"
import {
  MAJOR_NUMBER_PLACEMENTS,
  MAJOR_NUMBER_VERTICAL_ALIGNS,
  MAJOR_NUMBER_WEIGHTS,
} from "@/types/answerSheetDefinition.types"

import {
  flattenGlobalSettings,
  majorNumberSettingsFromLegacySettings,
  unflattenGlobalSettings,
} from "../../electron-src/lib/prisma/asbPaperSettingsConverters"

/** 既定の用紙設定を広げた、解答用紙1件の行 */
function asbDefinitionRowWith(
  majorNumberColumns: Pick<
    AsbDefinition,
    "majorNumberVerticalAlign" | "majorNumberPlacement"
  >
): AsbDefinition {
  return {
    ...flattenGlobalSettings(DEFAULT_SETTINGS),
    ...majorNumberColumns,
    id: "asb-1",
    name: "解答用紙",
    description: null,
    referenceDate: null,
    labelPresetMajor: null,
    labelPresetSub: null,
    labelPresetBranch: null,
    branchLabelScope: "subQuestion",
    createdAt: new Date("2026-12-01T00:00:00.000Z"),
    updatedAt: new Date("2026-12-01T00:00:00.000Z"),
    userId: "user-1",
  }
}

describe("DB の列との行き来", () => {
  it("3つの揃えと2つの置き場所は、そのまま行き来する", () => {
    for (const majorNumberVerticalAlign of MAJOR_NUMBER_VERTICAL_ALIGNS) {
      for (const majorNumberPlacement of MAJOR_NUMBER_PLACEMENTS) {
        const settings = unflattenGlobalSettings(
          asbDefinitionRowWith({
            majorNumberVerticalAlign,
            majorNumberPlacement,
          })
        )
        expect(settings.majorNumberVerticalAlign).toBe(majorNumberVerticalAlign)
        expect(settings.majorNumberPlacement).toBe(majorNumberPlacement)
        expect(flattenGlobalSettings(settings)).toMatchObject({
          majorNumberVerticalAlign,
          majorNumberPlacement,
        })
      }
    }
  })

  it("想定外の値は中央揃え・枠の中に倒す", () => {
    const settings = unflattenGlobalSettings(
      asbDefinitionRowWith({
        majorNumberVerticalAlign: "boxed-top",
        majorNumberPlacement: "",
      })
    )
    expect(settings.majorNumberVerticalAlign).toBe("middle")
    expect(settings.majorNumberPlacement).toBe("inside")
  })
})

describe("大問番号の太さと DB の列との行き来", () => {
  it("標準と太字は、そのまま行き来する", () => {
    for (const majorNumberWeight of MAJOR_NUMBER_WEIGHTS) {
      const settings = unflattenGlobalSettings({
        ...asbDefinitionRowWith({
          majorNumberVerticalAlign: "middle",
          majorNumberPlacement: "inside",
        }),
        fontMajorNumberWeight: majorNumberWeight,
      })
      expect(settings.fonts.majorNumberWeight).toBe(majorNumberWeight)
      expect(flattenGlobalSettings(settings)).toMatchObject({
        fontMajorNumberWeight: majorNumberWeight,
      })
    }
  })

  it("想定外の値は標準に倒す", () => {
    const settings = unflattenGlobalSettings({
      ...asbDefinitionRowWith({
        majorNumberVerticalAlign: "middle",
        majorNumberPlacement: "inside",
      }),
      fontMajorNumberWeight: "600",
    })
    expect(settings.fonts.majorNumberWeight).toBe("normal")
  })
})

describe("旧形式（.asb）の numberDisplayMode の読み替え", () => {
  it("四角（boxed-top）は上揃え・枠の中", () => {
    expect(
      majorNumberSettingsFromLegacySettings({ numberDisplayMode: "boxed-top" })
    ).toEqual({
      majorNumberVerticalAlign: "top",
      majorNumberPlacement: "inside",
    })
  })

  it("結合（multirow）は中央揃え・枠の中", () => {
    expect(
      majorNumberSettingsFromLegacySettings({ numberDisplayMode: "multirow" })
    ).toEqual({
      majorNumberVerticalAlign: "middle",
      majorNumberPlacement: "inside",
    })
  })

  it("値が無い・想定外の値は中央揃え・枠の中", () => {
    for (const legacySettings of [
      {},
      { numberDisplayMode: "outside" },
      { numberDisplayMode: null },
      { numberDisplayMode: 1 },
    ]) {
      expect(majorNumberSettingsFromLegacySettings(legacySettings)).toEqual({
        majorNumberVerticalAlign: "middle",
        majorNumberPlacement: "inside",
      })
    }
  })
})
