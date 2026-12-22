import type { FilterDef, FilterValue, SortOption } from "../../types/Types"
import SearchBar from "./SearchBar"
import FilterPanel from "./FilterPanel"
import SortToggle from "./SortToggle"

interface ContentListToolbarProps<T, C = undefined> {
  search: string
  onSearchChange: (value: string) => void
  searchPlaceholder: string
  filters: FilterDef<T, C>[]
  items: T[]
  activeFilters: Record<string, FilterValue[]>
  onToggleFilter: (key: string, value: FilterValue) => void
  onClearFilters: () => void
  context: C
  sortModes?: SortOption<T, C>[]
  sortModeKey?: string
  onSortModeChange?: (key: string) => void
}

/** One shared search/filter/sort header for public Catalog and Studio lists. */
export default function ContentListToolbar<T, C = undefined>({
  search, onSearchChange, searchPlaceholder, filters, items, activeFilters,
  onToggleFilter, onClearFilters, context, sortModes, sortModeKey, onSortModeChange,
}: ContentListToolbarProps<T, C>) {
  const showSort = Boolean(sortModes && sortModes.length > 1 && sortModeKey && onSortModeChange)
  return (
    <>
      <SearchBar
        value={search}
        onChange={onSearchChange}
        placeholder={searchPlaceholder}
        trailing={showSort ? (
          <SortToggle modes={sortModes!} currentKey={sortModeKey!} onChange={onSortModeChange!} />
        ) : undefined}
      />
      <FilterPanel
        filters={filters}
        items={items}
        active={activeFilters}
        onToggle={onToggleFilter}
        onClear={onClearFilters}
        context={context}
      />
    </>
  )
}
