import type { FilterDef, FilterOption } from "../../../../types/Types"
import type { Perk, AstralCore } from "../../../../types/Types"

const NO_CORE_SLUG = "__no_astral_core__"

type AstralCoreMap = Record<string, AstralCore>

function tierOptions(items: Perk[]): FilterOption[] {
  const set = new Set<number>()
  for (const p of items) {
    if (typeof p.tier === "number") set.add(p.tier)
  }
  return [...set].sort((a, b) => a - b).map((t) => ({
    value: t,
    label: `Tier ${t}`,
  }))
}

const PERK_TYPE_LABELS: Record<Perk["perk_type"], string> = {
  Perk: "Perk",
  Restricción: "Restricción",
}

function perkTypeOptions(items: Perk[]): FilterOption[] {
  const set = new Set<string>()
  for (const p of items) {
    if (p.perk_type) set.add(p.perk_type)
  }
  return [...set].sort().map((t) => ({
    value: t,
    label: PERK_TYPE_LABELS[t as Perk["perk_type"]] ?? t,
  }))
}

function astralCoreOptions(
  items: Perk[],
  astralCoreById: AstralCoreMap
): FilterOption[] {
  const seen = new Map<string, string>()
  let hasNoCore = false

  for (const perk of items) {
    if (!perk.astral_core_id) {
      hasNoCore = true
      continue
    }
    const ac = astralCoreById[perk.astral_core_id]
    if (ac && !seen.has(ac.id)) seen.set(ac.id, ac.name)
  }

  const options: FilterOption[] = [...seen]
    .sort((a, b) => a[1].localeCompare(b[1]))
    .map(([id, name]) => ({ value: id, label: name }))

  if (hasNoCore) {
    options.push({ value: NO_CORE_SLUG, label: "Sin Astral Core" })
  }
  return options
}

export function buildPerkFilters(): FilterDef<Perk, AstralCoreMap>[] {
  return [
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
        if (!p.astral_core_id) return values.includes(NO_CORE_SLUG)
        return values.includes(p.astral_core_id)
      },
    },
  ]
}