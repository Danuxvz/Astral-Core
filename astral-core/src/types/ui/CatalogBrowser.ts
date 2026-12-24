import type { ComponentType, ReactNode } from "react"
import type { FilterDef } from "./Filters"
import type { ItemCardProps } from "./ItemList"

export interface SortOption<T, C = undefined> {
  key: string
  label: string
  sort?: (a: T, b: T, context: C) => number
  groupBy?: (item: T, context: C) => string | null
  formatGroupLabel?: (key: string) => string
}

export interface CatalogBrowserConfig<T, C = undefined> {
  collection: string
  title: string
  subtitle?: string
  load: () => Promise<T[]>
  getId: (item: T) => string
  searchMatch: (item: T, query: string) => boolean
  filters: FilterDef<T, C>[]
  /** Fallback sort used when `sortModes` isn't provided. */
  sort?: (a: T, b: T, context: C) => number
  groupBy?: (item: T, context: C) => string | null
  formatGroupLabel?: (key: string) => string
  sortModes?: SortOption<T, C>[]
  ItemCard: ComponentType<ItemCardProps<T>>
  DetailView: ComponentType<{ item: T }>
  EmptyDetail?: ReactNode
  /** Optional external-store bridge for catalogs that share Zustand state. */
  subscribeItems?: (listener: () => void) => () => void
  getItemsSnapshot?: () => T[]
}
