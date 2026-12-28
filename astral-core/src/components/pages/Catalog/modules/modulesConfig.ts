import type { CatalogBrowserConfig, FilterDef, FilterOption, Catalog, Module } from "../../../../types/Types"
import { fetchCatalogModules } from "../../../../services/ModuleService"
import TagFilterOption from "../../../ui/FilterOption"
import ModuleItemCard from "./ModuleItemCard"
import ModuleDetail from "./ModuleDetail"
import { extractRichTextTagSlugs } from "../../../../services/richTextTags"

const SORT_LAST = "\uffff"
const ABYSSAL_FILTER = "__abyssal__"
const MODULE_TYPE_ORDER: Record<string, number> = { effect: 0, range: 1, special: 2 }

function tierOptions(items: Module[]): FilterOption[] {
  const set = new Set(items.map((module) => module.tier).filter((tier): tier is number => typeof tier === "number"))
  return [...set].sort((a, b) => a - b).map((tier) => ({ value: tier, label: `Tier ${tier}` }))
}

function moduleTypeOptions(items: Module[]): FilterOption[] {
  const set = new Set(items.map((module) => module.module_type).filter(Boolean))
  const labels: Record<string, string> = { effect: "Efecto", range: "Rango", special: "Especial" }
  return [...set].sort().map((type) => ({ value: type, label: labels[type] ?? type }))
}

function constellationOptions(items: Module[], moduleToCatalogs: Record<string, Catalog[]>): FilterOption[] {
  const seen = new Map<string, string>()
  for (const item of items) {
    for (const catalog of moduleToCatalogs[item.id] ?? []) {
      if (!seen.has(catalog.id)) seen.set(catalog.id, catalog.name)
    }
  }
  const options = [...seen].sort((a, b) => a[1].localeCompare(b[1])).map(([id, name]) => ({ value: id, label: name }))
  if (items.some((item) => item.variant_type === "abyssal")) options.push({ value: ABYSSAL_FILTER, label: "Abyssal" })
  return options
}

function requirementTagSlug(item: Module): string {
  if (item.cost_tag === "ep_cost" || item.cost_tag === "hp_cost") return item.cost_value?.trim() ? item.cost_tag : ""
  return item.cost_value?.trim() || item.cost_tag || ""
}

function moduleTagSlugs(item: Module): string[] {
  const requirement = requirementTagSlug(item)
  return [
    ...(item.tags ?? []).filter((slug) => slug !== item.cost_tag && slug !== "ep_cost" && slug !== "hp_cost"),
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
  if (module.variant_type === "abyssal") return "Abyssal"
  return (moduleToCatalogs[module.id] ?? []).map((catalog) => catalog.name).sort((a, b) => a.localeCompare(b))[0] ?? SORT_LAST
}

function tierThenTypeThenCatalog(a: Module, b: Module, moduleToCatalogs: Record<string, Catalog[]>): number {
  return a.tier - b.tier || (MODULE_TYPE_ORDER[a.module_type] ?? 9) - (MODULE_TYPE_ORDER[b.module_type] ?? 9) || moduleCatalogName(a, moduleToCatalogs).localeCompare(moduleCatalogName(b, moduleToCatalogs)) || a.name.localeCompare(b.name)
}

function tierThenCatalogThenType(a: Module, b: Module, moduleToCatalogs: Record<string, Catalog[]>): number {
  return a.tier - b.tier || moduleCatalogName(a, moduleToCatalogs).localeCompare(moduleCatalogName(b, moduleToCatalogs)) || (MODULE_TYPE_ORDER[a.module_type] ?? 9) - (MODULE_TYPE_ORDER[b.module_type] ?? 9) || a.name.localeCompare(b.name)
}

function tierThenAlphabetical(a: Module, b: Module): number {
  return a.tier - b.tier || a.name.localeCompare(b.name)
}

export function buildModuleFilters(): FilterDef<Module, Record<string, Catalog[]>>[] {
  return [
    { key: "tier", label: "Tier", options: tierOptions, match: (module, values) => values.includes(module.tier) },
    { key: "module_type", label: "Tipo", options: moduleTypeOptions, match: (module, values) => values.includes(module.module_type) },
    {
      key: "constellation",
      label: "Constellación",
      options: constellationOptions,
      match: (module, values, moduleToCatalogs) => (values.includes(ABYSSAL_FILTER) && module.variant_type === "abyssal") || (moduleToCatalogs[module.id] ?? []).some((catalog) => values.includes(catalog.id)),
    },
    { key: "tags", label: "Etiquetas", layout: "tags", options: tagOptions, match: (module, values) => moduleTagSlugs(module).some((tag) => values.includes(tag)), renderOption: TagFilterOption },
  ]
}

export const modulesConfig: CatalogBrowserConfig<Module, Record<string, Catalog[]>> = {
  collection: "módulos",
  title: "Módulos",
  subtitle: "Explora todos los módulos de Astral Core.",
  load: fetchCatalogModules,
  getId: (module) => module.id,
  searchMatch: (module, query) => module.name.toLowerCase().includes(query) || module.description.toLowerCase().includes(query) || moduleTagSlugs(module).some((tag) => tag.toLowerCase().includes(query)),
  sortModes: [
    { key: "type", label: "Tipo", sort: tierThenTypeThenCatalog, groupBy: (module) => `Tier ${module.tier}` },
    { key: "catalog", label: "Constelación", sort: tierThenCatalogThenType, groupBy: (module) => `Tier ${module.tier}` },
    { key: "alpha", label: "Alfabético", sort: tierThenAlphabetical, groupBy: (module) => `Tier ${module.tier}` },
  ],
  filters: buildModuleFilters(),
  ItemCard: ModuleItemCard,
  DetailView: ModuleDetail,
}
