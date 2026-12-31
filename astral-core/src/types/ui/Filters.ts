import type { ComponentType } from "react"

export type FilterValue = string | number | boolean

export interface FilterOption {
  value: FilterValue
  label: string
}

export type FilterLayout = "chips" | "tags"

export interface FilterOptionRenderProps {
  option: FilterOption
  isActive: boolean
}

export interface FilterDef<T, C = undefined> {
  key: string
  label: string
  layout?: FilterLayout
  showSingleOption?: boolean
  options: (items: T[], context: C) => FilterOption[]
  match: (item: T, values: FilterValue[], context: C) => boolean
  renderOption?: ComponentType<FilterOptionRenderProps>
}