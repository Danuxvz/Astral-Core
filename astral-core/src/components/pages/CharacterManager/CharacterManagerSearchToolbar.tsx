import { useMemo, useState } from "react"
import type { FilterDef, FilterOption, FilterValue, SortOption } from "../../../types/Types"
import ContentListToolbar from "../../ui/ContentListToolbar"
import TagFilterOption from "../../ui/FilterOption"
import "../../styles/CharacterManagerSearchToolbar.scss"

type Searchable = {
  id: string
  name: string
  description?: string | null
  tags?: string[] | null
  created_at?: string | null
  updated_at?: string | null
  skills?: unknown[]
}

function tagSlugs(item: Searchable): string[] {
  return [...new Set((item.tags ?? []).map((tag) => String(tag).trim()).filter(Boolean))]
}

function searchableText<T extends Searchable>(item: T, extraText?: (item: T) => string): string {
  const linkedSkills = Array.isArray(item.skills)
    ? item.skills.map((skill) => String((skill as { name?: string })?.name ?? "")).join(" ")
    : ""
  return [item.name, item.description ?? "", ...tagSlugs(item), linkedSkills, extraText?.(item) ?? ""].join(" ").toLocaleLowerCase()
}

/** Shared Character Manager list controls, built on the same Catalog/Studio UI. */
export function useCharacterManagerSearch<T extends Searchable>(items: T[], placeholder: string, getExtraSearchText?: (item: T) => string) {
  const [search, setSearch] = useState("")
  const [activeFilters, setActiveFilters] = useState<Record<string, FilterValue[]>>({})
  const [sortKey, setSortKey] = useState("alpha")

  const filters = useMemo<FilterDef<T, undefined>[]>(() => {
    const result: FilterDef<T, undefined>[] = [{
      key: "tags",
      label: "Tags",
      layout: "tags",
      options: (rows: T[]): FilterOption[] => {
        const values = new Set<string>()
        rows.forEach((item) => tagSlugs(item).forEach((slug) => values.add(slug)))
        return [...values].sort((a, b) => a.localeCompare(b)).map((slug) => ({ value: slug, label: slug }))
      },
      match: (item, values) => tagSlugs(item).some((slug) => values.includes(slug)),
      renderOption: TagFilterOption,
    }]

    // This filter appears on item pickers and other rows that really own skills.
    if (items.some((item) => Array.isArray(item.skills))) {
      result.push({
        key: "has_skills",
        label: "Linked skills",
        options: () => [
          { value: true, label: "Has skills" },
          { value: false, label: "No skills" },
        ],
        match: (item, values) => values.includes(Boolean(item.skills?.length)),
      })
    }
    return result
  }, [items])

  const sortModes = useMemo<SortOption<T, undefined>[]>(() => [
    { key: "alpha", label: "A–Z", sort: (a, b) => a.name.localeCompare(b.name) },
    {
      key: "recent",
      label: "Recently updated",
      sort: (a, b) => String(b.updated_at ?? b.created_at ?? "").localeCompare(String(a.updated_at ?? a.created_at ?? "")) || a.name.localeCompare(b.name),
    },
  ], [])

  const visibleItems = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()
    const mode = sortModes.find((entry) => entry.key === sortKey) ?? sortModes[0]
    return items.filter((item) => {
      if (query && !searchableText(item, getExtraSearchText).includes(query)) return false
      return filters.every((filter) => {
        const selected = activeFilters[filter.key] ?? []
        return selected.length === 0 || filter.match(item, selected, undefined)
      })
    }).sort((a, b) => mode.sort?.(a, b, undefined) ?? a.name.localeCompare(b.name))
  }, [items, search, activeFilters, filters, sortKey, sortModes, getExtraSearchText])

  const toggleFilter = (key: string, value: FilterValue) => {
    setActiveFilters((previous) => {
      const current = previous[key] ?? []
      const next = current.includes(value) ? current.filter((entry) => entry !== value) : [...current, value]
      return { ...previous, [key]: next }
    })
  }

  const toolbar = (
    <ContentListToolbar
      search={search}
      onSearchChange={setSearch}
      searchPlaceholder={placeholder}
      filters={filters}
      items={items}
      activeFilters={activeFilters}
      onToggleFilter={toggleFilter}
      onClearFilters={() => setActiveFilters({})}
      context={undefined}
      sortModes={sortModes}
      sortModeKey={sortKey}
      onSortModeChange={setSortKey}
    />
  )

  return { search, setSearch, visibleItems, toolbar, activeFilters, setActiveFilters }
}

export function getItemTagSlugs(item: Searchable): string[] {
  return tagSlugs(item)
}
