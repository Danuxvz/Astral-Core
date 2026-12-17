import type {
  CatalogBrowserConfig,
  FilterDef,
  FilterOption,
  Catalog,
} from "../../../../types/Types"
import type { Module } from "../../../../types/Types"
import { fetchModules } from "../../../../services/ModuleService"
import TagFilterOption from "../../../ui/FilterOption"
import ModuleItemCard from "./ModuleItemCard"
import ModuleDetail from "./ModuleDetail"

function tierOptions(items: Module[]): FilterOption[] {
  const set = new Set<number>()
  for (const m of items) {
    if (typeof m.tier === "number") set.add(m.tier)
  }
  return [...set].sort((a, b) => a - b).map((t) => ({
    value: t,
    label: `Tier ${t}`,
  }))
}

function moduleTypeOptions(items: Module[]): FilterOption[] {
  const set = new Set<string>()
  for (const m of items) {
    if (m.module_type) set.add(m.module_type)
  }
  return [...set].sort().map((t) => ({
    value: t,
    label: t.charAt(0).toUpperCase() + t.slice(1),
  }))
}

function constellationOptions(
  items: Module[],
  moduleToCatalogs: Record<string, Catalog[]>
): FilterOption[] {
  const seen = new Map<string, string>()
  for (const item of items) {
    for (const catalog of moduleToCatalogs[item.id] ?? []) {
      if (!seen.has(catalog.id)) seen.set(catalog.id, catalog.name)
    }
  }
  return [...seen]
    .sort((a, b) => a[1].localeCompare(b[1]))
    .map(([id, name]) => ({ value: id, label: name }))
}

function tagOptions(items: Module[]): FilterOption[] {
  const set = new Set<string>()
  for (const item of items) {
    for (const slug of item.tags ?? []) set.add(slug)
  }
  return [...set].sort().map((slug) => ({ value: slug, label: slug }))
}

/* ---- Sort helpers ---- */

const SORT_LAST = "\uffff"

function tierThenConstellation(
  a: Module,
  b: Module,
  moduleToCatalogs: Record<string, Catalog[]>
): number {
  if (a.tier !== b.tier) return a.tier - b.tier

  const aCats = moduleToCatalogs[a.id] ?? []
  const bCats = moduleToCatalogs[b.id] ?? []
  const aName = aCats.length > 0 ? aCats[0].name : SORT_LAST
  const bName = bCats.length > 0 ? bCats[0].name : SORT_LAST

  const byConstellation = aName.localeCompare(bName)
  if (byConstellation !== 0) return byConstellation

  return a.name.localeCompare(b.name)
}

function alphabeticalModule(a: Module, b: Module): number {
  return a.name.localeCompare(b.name)
}

/** Filters reusable by the studio page. */
export function buildModuleFilters(): FilterDef<
  Module,
  Record<string, Catalog[]>
>[] {
  return [
    {
      key: "tier",
      label: "Tier",
      options: (items) => tierOptions(items),
      match: (m, values) => values.includes(m.tier),
    },
    {
      key: "module_type",
      label: "Type",
      options: (items) => moduleTypeOptions(items),
      match: (m, values) => values.includes(m.module_type),
    },
    {
      key: "constellation",
      label: "Constellation",
      options: constellationOptions,
      match: (m, values, moduleToCatalogs) => {
        const cats = moduleToCatalogs[m.id] ?? []
        return cats.some((c) => values.includes(c.id))
      },
    },
    {
      key: "tags",
      label: "Tags",
      layout: "tags",
      options: (items) => tagOptions(items),
      match: (m, values) => (m.tags ?? []).some((t) => values.includes(t)),
      renderOption: TagFilterOption,
    },
  ]
}

export const modulesConfig: CatalogBrowserConfig<
  Module,
  Record<string, Catalog[]>
> = {
  collection: "modules",
  title: "Modules",
  subtitle: "Browse every module in Astral Core.",

  load: fetchModules,
  getId: (m) => m.id,

  searchMatch: (m, q) =>
    m.name.toLowerCase().includes(q) ||
    m.description.toLowerCase().includes(q) ||
    (m.tags ?? []).some((t) => t.toLowerCase().includes(q)),

  sortModes: [
    {
      key: "tier-constellation",
      label: "tier",
      sort: tierThenConstellation,
      groupBy: (m) => `Tier ${m.tier}`,
    },
    {
      key: "alpha",
      label: "abc",
      sort: alphabeticalModule,
    },
  ],

  filters: buildModuleFilters(),

  ItemCard: ModuleItemCard,
  DetailView: ModuleDetail,
}