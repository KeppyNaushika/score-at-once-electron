"use client"

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  MEMBERSHIP_STATUS_FILTER_OPTIONS,
  MEMBERSHIP_STATUS_FILTERS,
  type MembershipStatusFilter,
} from "@/lib/membership"
import { isOneOf } from "@/types/stringUnion"

interface MembershipStatusToggleProps {
  statusFilter: MembershipStatusFilter
  onStatusFilterChange: (statusFilter: MembershipStatusFilter) => void
}

/** 学級の在籍を在籍中・過去在籍で絞り込むトグル */
export function MembershipStatusToggle({
  statusFilter,
  onStatusFilterChange,
}: MembershipStatusToggleProps) {
  return (
    <ToggleGroup
      selectionMode="single"
      disallowEmptySelection
      variant="outline"
      size="sm"
      spacing={0}
      selectedKeys={[statusFilter]}
      aria-label="在籍状況で絞り込む"
      onSelectionChange={(selectedKeys) => {
        selectedKeys.forEach((selectedKey) => {
          const selectedStatusFilter = String(selectedKey)
          if (isOneOf(MEMBERSHIP_STATUS_FILTERS, selectedStatusFilter)) {
            onStatusFilterChange(selectedStatusFilter)
          }
        })
      }}
    >
      {MEMBERSHIP_STATUS_FILTER_OPTIONS.map((filterOption) => (
        <ToggleGroupItem
          key={filterOption.statusFilter}
          id={filterOption.statusFilter}
          className="px-3"
        >
          {filterOption.label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
