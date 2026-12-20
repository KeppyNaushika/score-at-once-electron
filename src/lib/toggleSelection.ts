import type { Key } from "react-aria-components"

import { isOneOf } from "@/types/stringUnion"

/**
 * 単一選択の ToggleGroup の `onSelectionChange` に渡す受け口。
 *
 * react-aria の ToggleButtonGroup は選ばれた key を Set で渡す。選択を外させない画面では
 * `disallowEmptySelection` を付けるので空の Set は来ないが、key は `Key`（string | number）
 * なので、選択肢の値だけを型を保って `onSelect` へ渡す（選択肢に無い key・空の Set は捨てる）。
 */
export const selectSingleOption =
  <TValue extends string>(
    values: readonly TValue[],
    onSelect: (value: TValue) => void
  ) =>
  (selectedKeys: Set<Key>): void => {
    const [selectedKey] = selectedKeys
    if (selectedKey === undefined) return
    const selectedValue = String(selectedKey)
    if (isOneOf(values, selectedValue)) onSelect(selectedValue)
  }
