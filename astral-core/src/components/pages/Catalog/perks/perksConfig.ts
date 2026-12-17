import type {
  CatalogBrowserConfig,
  FilterOption,
  AstralCore,
} from "../../../../types/Types"
import type { Perk } from "../../../../types/Types"
import { fetchPerks } from "../../../../services/PerkService"
import TagFilterOption from "../../../ui/FilterOption"
import PerkItemCard from "./PerkItemCard"
import PerkDetail from "./PerkDetail"

/** Sentinel value for perks with no astral core ("Origen"). */
const ORIGEN_SLUG = "__origen__"

type AstralCoreMap = Record<string, AstralCore>

/* ---- Filter option builders ---- */

function tierOptions(items: Perk[]): FilterOption[] {
  const set = new Set<number>()
  for (const p of items) {
    if (typeof p.tier === "number") set.add(p.tier)
  }
  return [...set]
    .sort((a, b) => a - b)
    .map((t) => ({ value: t, label: `Tier ${t}` }))
}

const PERK_TYPE_LABELS: Record<Perk["perk_type"], string> = {
  Perk: "Perk",
  Desventaja: "Desventaja",
  Restricción: "Restricción",
}

function perkTypeOptions(items: Perk[]): FilterOption[] {
  const set = new Set<string>()
  for (const p of items) {
    if (p.perk_type) set.add(p.perk_type)
  }
  return [...set]
    .sort()
    .map((t) => ({
      value: t,
      label: PERK_TYPE_LABELS[t as Perk["perk_type"]] ?? t,
    }))
}

function astralCoreOptions(
  items: Perk[],
  astralCoreById: AstralCoreMap
): FilterOption[] {
  const seen = new Map<string, string>()
  let hasOrigen = false

  for (const perk of items) {
    if (!perk.astral_core_id) {
      hasOrigen = true
      continue
    }
    const ac = astralCoreById[perk.astral_core_id]
    if (ac && !seen.has(ac.id)) seen.set(ac.id, ac.name)
  }

  const options: FilterOption[] = [...seen]
    .sort((a, b) => a[1].localeCompare(b[1]))
    .map(([id, name]) => ({ value: id, label: name }))

  if (hasOrigen) {
    options.push({ value: ORIGEN_SLUG, label: "Origen" })
  }

  return options
}

function tagOptions(items: Perk[]): FilterOption[] {
  const set = new Set<string>()
  for (const item of items) {
    for (const slug of item.tags ?? []) set.add(slug)
  }
  return [...set].sort().map((slug) => ({ value: slug, label: slug }))
}

/* ---- Sort helpers ---- */

const SORT_LAST = "\uffff"

function tierThenAstralCore(
  a: Perk,
  b: Perk,
  astralCoreById: AstralCoreMap
): number {
  if (a.tier !== b.tier) return a.tier - b.tier

  const aAC = a.astral_core_id ? astralCoreById[a.astral_core_id] : undefined
  const bAC = b.astral_core_id ? astralCoreById[b.astral_core_id] : undefined
  const aName = aAC?.name ?? SORT_LAST
  const bName = bAC?.name ?? SORT_LAST

  const byAstral = aName.localeCompare(bName)
  if (byAstral !== 0) return byAstral

  return a.name.localeCompare(b.name)
}

function alphabeticalPerk(a: Perk, b: Perk): number {
  return a.name.localeCompare(b.name)
}

/* ---- Config ---- */

export const perksConfig: CatalogBrowserConfig<Perk, AstralCoreMap> = {
  collection: "perks",
  title: "Perks",
  subtitle: "Explora todos los perks de Astral Core.",

  load: fetchPerks,
  getId: (p) => p.id,

  searchMatch: (p, q) =>
    p.name.toLowerCase().includes(q) ||
    p.description.toLowerCase().includes(q) ||
    (p.tags ?? []).some((t) => t.toLowerCase().includes(q)),

  sortModes: [
    {
      key: "tier-astral",
      label: "tier",
      sort: tierThenAstralCore,
      groupBy: (p) => `Tier ${p.tier}`,
    },
    {
      key: "alpha",
      label: "abc",
      sort: alphabeticalPerk,
    },
  ],

  filters: [
    {
      key: "tier",
      label: "Tier",
      options: (items) => tierOptions(items),
      match: (p, values) => values.includes(p.tier),
    },
    {
      key: "perk_type",
      label: "Tipo",
      options: (items) => perkTypeOptions(items),
      match: (p, values) => values.includes(p.perk_type),
    },
    {
      key: "astral_core",
      label: "Astral Core",
      options: astralCoreOptions,
      match: (p, values) => {
        if (!p.astral_core_id) return values.includes(ORIGEN_SLUG)
        return values.includes(p.astral_core_id)
      },
    },
    {
      key: "tags",
      label: "Etiquetas",
      layout: "tags",
      options: (items) => tagOptions(items),
      match: (p, values) => (p.tags ?? []).some((t) => values.includes(t)),
      renderOption: TagFilterOption,
    },
  ],

  ItemCard: PerkItemCard,
  DetailView: PerkDetail,
}