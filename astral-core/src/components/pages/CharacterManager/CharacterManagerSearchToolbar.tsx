import { useEffect, useMemo, useState } from "react"
import type { FilterDef, FilterOption, FilterValue, SortOption } from "../../../types/Types"
import { useCatalogStore } from "../../../db/store/CatalogStore"
import ContentListToolbar from "../../ui/ContentListToolbar"
import TagFilterOption from "../../ui/FilterOption"
import "../../styles/CharacterManagerSearchToolbar.scss"

type SearchableModule = {
  tier?: number | string | null
  origin_catalog_id?: string | null
  source_catalog_id?: string | null
}

type SearchableSkillModule = {
  catalog_id?: string | null
  module?: unknown
}

type SearchableSkill = {
  name?: string
  modules?: unknown
}

type Searchable = {
  id: string
  name: string
  description?: string | null
  tags?: string[] | null
  created_at?: string | null
  updated_at?: string | null
  tier?: number | string | null
  astral_core_id?: string | null
  astral_core_name?: string | null
  astral_core?: string | null
  skills?: unknown[]
  // Different content models expose their own module relation shapes. Keep
  // the boundary unopinionated and validate each entry before sorting.
  modules?: unknown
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

function finiteTier(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

/**
 * Items can contain modules directly (components) or through linked skills
 * (equipment/consumables). Use those modules when the item has no own tier.
 */
function linkedModules(item: Searchable): Array<{ module: SearchableModule; catalogId: string | null }> {
  const result: Array<{ module: SearchableModule; catalogId: string | null }> = []

  const directModules = Array.isArray(item.modules) ? item.modules : []
  for (const rawModule of directModules) {
    if (!rawModule || typeof rawModule !== "object") continue
    const entry = rawModule as SearchableSkillModule & SearchableModule
    const nestedModule = entry.module && typeof entry.module === "object"
      ? entry.module as SearchableModule
      : null
    const module = nestedModule ?? entry
    result.push({
      module,
      catalogId: entry.catalog_id ?? module.source_catalog_id ?? module.origin_catalog_id ?? null,
    })
  }

  const linkedSkills = Array.isArray(item.skills) ? item.skills : []
  for (const rawSkill of linkedSkills) {
    if (!rawSkill || typeof rawSkill !== "object") continue
    const skill = rawSkill as SearchableSkill
    const skillModules = Array.isArray(skill.modules) ? skill.modules : []
    for (const rawEntry of skillModules) {
      // Skill slots may intentionally be empty (null) in character/item data.
      // Ignore empty slots instead of crashing the picker while computing sort keys.
      if (!rawEntry || typeof rawEntry !== "object") continue
      const entry = rawEntry as SearchableSkillModule
      if (!entry.module || typeof entry.module !== "object") continue
      const module = entry.module as SearchableModule
      result.push({
        module,
        catalogId: entry.catalog_id ?? module.source_catalog_id ?? module.origin_catalog_id ?? null,
      })
    }
  }

  return result
}

function itemTier(item: Searchable): number {
  const ownTier = finiteTier(item.tier)
  if (ownTier !== null) return ownTier

  const tiers = linkedModules(item)
    .map(({ module }) => finiteTier(module.tier))
    .filter((tier): tier is number => tier !== null)

  // When an item has several linked modules, its highest-tier module defines
  // the item's effective tier for picker ordering.
  return tiers.length ? Math.max(...tiers) : Number.POSITIVE_INFINITY
}

function itemAstralCore(
  item: Searchable,
  astralCoreById: Record<string, { name?: string; sort_order?: number }>,
  coresByCatalog: Record<string, Array<{ name?: string; sort_order?: number }>>,
): { order: number; name: string } {
  const directName = item.astral_core_name ?? item.astral_core ?? ""
  const directCore = item.astral_core_id ? astralCoreById[item.astral_core_id] : undefined
  if (directCore) {
    return {
      order: finiteTier(directCore.sort_order) ?? Number.POSITIVE_INFINITY,
      name: String(directCore.name ?? directName),
    }
  }
  if (directName) return { order: Number.POSITIVE_INFINITY, name: directName }

  const linkedCores = linkedModules(item).flatMap(({ catalogId }) =>
    catalogId ? coresByCatalog[catalogId] ?? [] : [],
  )
  linkedCores.sort((a, b) =>
    (finiteTier(a.sort_order) ?? Number.POSITIVE_INFINITY) -
      (finiteTier(b.sort_order) ?? Number.POSITIVE_INFINITY) ||
    String(a.name ?? "").localeCompare(String(b.name ?? "")),
  )

  const core = linkedCores[0]
  return {
    order: core ? finiteTier(core.sort_order) ?? Number.POSITIVE_INFINITY : Number.POSITIVE_INFINITY,
    name: String(core?.name ?? ""),
  }
}

/** Shared Character Manager list controls, built on the same Catalog/Studio UI. */
export function useCharacterManagerSearch<T extends Searchable>(items: T[], placeholder: string, getExtraSearchText?: (item: T) => string) {
  const [search, setSearch] = useState("")
  const [activeFilters, setActiveFilters] = useState<Record<string, FilterValue[]>>({})
  const [sortKey, setSortKey] = useState("tier")

  const astralCoreById = useCatalogStore((state) => state.astralCoreById)
  const coresByCatalog = useCatalogStore((state) => state.coresByCatalog)
  const catalogsLoaded = useCatalogStore((state) => state.loaded)
  const loadCatalogs = useCatalogStore((state) => state.loadCatalogs)

  useEffect(() => {
    if (!catalogsLoaded) void loadCatalogs()
  }, [catalogsLoaded, loadCatalogs])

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
    {
      key: "tier",
      label: "Tier",
      sort: (a, b) => {
        const aTier = itemTier(a)
        const bTier = itemTier(b)
        if (aTier !== bTier) return aTier < bTier ? -1 : 1

        const aCore = itemAstralCore(a, astralCoreById, coresByCatalog)
        const bCore = itemAstralCore(b, astralCoreById, coresByCatalog)
        const coreOrder = aCore.order === bCore.order ? 0 : aCore.order < bCore.order ? -1 : 1
        return coreOrder || aCore.name.localeCompare(bCore.name) || a.name.localeCompare(b.name)
      },
    },
    { key: "alpha", label: "A–Z", sort: (a, b) => a.name.localeCompare(b.name) },
    {
      key: "recent",
      label: "Recently updated",
      sort: (a, b) => String(b.updated_at ?? b.created_at ?? "").localeCompare(String(a.updated_at ?? a.created_at ?? "")) || a.name.localeCompare(b.name),
    },
  ], [astralCoreById, coresByCatalog])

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
