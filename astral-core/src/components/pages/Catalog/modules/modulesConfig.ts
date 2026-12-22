import type { CatalogBrowserConfig, FilterDef, FilterOption, Catalog, Module } from "../../../../types/Types"
import { fetchModules } from "../../../../services/ModuleService"
import TagFilterOption from "../../../ui/FilterOption"
import ModuleItemCard from "./ModuleItemCard"
import ModuleDetail from "./ModuleDetail"
import { extractRichTextTagSlugs } from "../../../../services/richTextTags"

const SORT_LAST = "\uffff"
const MODULE_TYPE_ORDER: Record<string, number> = { effect: 0, range: 1, special: 2 }

function tierOptions(items: Module[]): FilterOption[] {
  const set = new Set(items.map((m) => m.tier).filter((t): t is number => typeof t === "number"))
  return [...set].sort((a, b) => a - b).map((t) => ({ value: t, label: `Tier ${t}` }))
}
function moduleTypeOptions(items: Module[]): FilterOption[] {
  const set = new Set(items.map((m) => m.module_type).filter(Boolean))
  const labels: Record<string, string> = { effect: "Efecto", range: "Rango", special: "Especial" }
  return [...set].sort().map((t) => ({ value: t, label: labels[t] ?? t }))
}
function constellationOptions(items: Module[], moduleToCatalogs: Record<string, Catalog[]>): FilterOption[] {
  const seen = new Map<string, string>()
  for (const item of items) for (const catalog of moduleToCatalogs[item.id] ?? []) if (!seen.has(catalog.id)) seen.set(catalog.id, catalog.name)
  return [...seen].sort((a, b) => a[1].localeCompare(b[1])).map(([id, name]) => ({ value: id, label: name }))
}
function requirementTagSlug(item: Module): string {
  if (item.cost_tag === "ep_cost" || item.cost_tag === "hp_cost") {
    return item.cost_value?.trim() ? item.cost_tag : ""
  }
  return item.cost_value?.trim() || item.cost_tag || ""
}

function moduleTagSlugs(item: Module): string[] {
  const requirement = requirementTagSlug(item)
  return [
    ...(item.tags ?? []).filter(
      (slug) => slug !== item.cost_tag && slug !== "ep_cost" && slug !== "hp_cost"
    ),
    ...(requirement ? [requirement] : []),
    ...extractRichTextTagSlugs(item.description),
  ]
}

function tagOptions(items: Module[]): FilterOption[] {
  const set = new Set<string>()
  for (const item of items) for (const slug of moduleTagSlugs(item)) set.add(slug)
  return [...set].sort().map((slug) => ({ value: slug, label: slug }))
}
function moduleCatalogName(module: Module, moduleToCatalogs: Record<string, Catalog[]>): string {
  return (moduleToCatalogs[module.id] ?? []).filter((catalog) => catalog.name.toLowerCase() !== "abismo").map((catalog) => catalog.name).sort((a, b) => a.localeCompare(b))[0] ?? SORT_LAST
}
function tierThenTypeThenCatalog(a: Module, b: Module, moduleToCatalogs: Record<string, Catalog[]>): number {
  return a.tier - b.tier || (MODULE_TYPE_ORDER[a.module_type] ?? 9) - (MODULE_TYPE_ORDER[b.module_type] ?? 9) || moduleCatalogName(a, moduleToCatalogs).localeCompare(moduleCatalogName(b, moduleToCatalogs)) || a.name.localeCompare(b.name)
}
function tierThenCatalogThenType(a: Module, b: Module, moduleToCatalogs: Record<string, Catalog[]>): number {
  return a.tier - b.tier || moduleCatalogName(a, moduleToCatalogs).localeCompare(moduleCatalogName(b, moduleToCatalogs)) || (MODULE_TYPE_ORDER[a.module_type] ?? 9) - (MODULE_TYPE_ORDER[b.module_type] ?? 9) || a.name.localeCompare(b.name)
}
function tierThenAlphabetical(a: Module, b: Module): number { return a.tier - b.tier || a.name.localeCompare(b.name) }

export function buildModuleFilters(): FilterDef<Module, Record<string, Catalog[]>>[] {
  return [
    { key: "tier", label: "Tier", options: (items) => tierOptions(items), match: (m, values) => values.includes(m.tier) },
    { key: "module_type", label: "Tipo", options: (items) => moduleTypeOptions(items), match: (m, values) => values.includes(m.module_type) },
    { key: "constellation", label: "Constellación", options: constellationOptions, match: (m, values, moduleToCatalogs) => (moduleToCatalogs[m.id] ?? []).some((c) => values.includes(c.id)) },
    { key: "tags", label: "Etiquetas", layout: "tags", options: (items) => tagOptions(items), match: (m, values) => moduleTagSlugs(m).some((t) => values.includes(t)), renderOption: TagFilterOption },
  ]
}

export const modulesConfig: CatalogBrowserConfig<Module, Record<string, Catalog[]>> = {
  collection: "módulos", title: "Módulos", subtitle: "Explora todos los módulos de Astral Core.", load: fetchModules, getId: (m) => m.id,
  searchMatch: (m, q) => m.name.toLowerCase().includes(q) || m.description.toLowerCase().includes(q) || moduleTagSlugs(m).some((t) => t.toLowerCase().includes(q)),
  sortModes: [
    { key: "type", label: "Tipo", sort: tierThenTypeThenCatalog, groupBy: (m) => `Tier ${m.tier}` },
    { key: "catalog", label: "Constelación", sort: tierThenCatalogThenType, groupBy: (m) => `Tier ${m.tier}` },
    { key: "alpha", label: "Alfabético", sort: tierThenAlphabetical, groupBy: (m) => `Tier ${m.tier}` },
  ],
  filters: buildModuleFilters(), ItemCard: ModuleItemCard, DetailView: ModuleDetail,
}
