import type {
  CatalogBrowserConfig,
  FilterDef,
  FilterOption,
  StatKey,
  SkillWithModules,
} from "../../../../types/Types"
import { fetchAllSkillsFull } from "../../../../services/SkillService"
import SkillCard from "./SkillCard"
import SkillDetailView from "./SkillDetailView"

const STAT_LABELS: Record<StatKey, string> = {
  mig: "MIG", dex: "DEX", wlp: "WLP", int: "INT", stl: "STL",
  hp: "HP", ep: "EP", df: "DF", dm: "DM", impr: "IMPR",
  mov: "MOV", atk: "ATK", dmg: "DMG", equip: "EQUIP",
}

const PRIMARY_STATS: StatKey[] = ["mig", "dex", "wlp", "int", "stl"]

function spOptions(items: SkillWithModules[]): FilterOption[] {
  const set = new Set<number>()
  for (const s of items) if (typeof s.spCost === "number") set.add(s.spCost)
  return [...set]
    .sort((a, b) => a - b)
    .map((n) => ({ value: n, label: `${n} SP` }))
}

function statOptions(items: SkillWithModules[]): FilterOption[] {
  const set = new Set<string>()
  for (const s of items) {
    if (s.stat_a) set.add(s.stat_a)
    if (s.stat_b) set.add(s.stat_b)
  }
  return [...set]
    .sort()
    .map((key) => ({ value: key, label: STAT_LABELS[key as StatKey] ?? key }))
}

export function buildSkillFilters(): FilterDef<SkillWithModules>[] {
  return [
    {
      key: "sp",
      label: "Coste SP",
      options: spOptions,
      match: (s, values) => values.includes(s.spCost),
    },
    {
      key: "stat",
      label: "Stat",
      options: statOptions,
      match: (s, values) =>
        values.includes(s.stat_a) || values.includes(s.stat_b),
    },
  ]
}

/* ---- Sort helpers ---- */

function bySpCostDesc(a: SkillWithModules, b: SkillWithModules): number {
  return b.spCost - a.spCost || a.name.localeCompare(b.name)
}

function alphabeticalSkill(
  a: SkillWithModules,
  b: SkillWithModules
): number {
  return a.name.localeCompare(b.name)
}

/* ---- Config ---- */

export const catalogSkillsConfig: CatalogBrowserConfig<SkillWithModules> = {
  collection: "skills",
  title: "Skills",
  subtitle: "Habilidades creadas por la comunidad de Astral Core.",

  load: fetchAllSkillsFull,
  getId: (s) => s.id,

  searchMatch: (s, q) =>
    s.name.toLowerCase().includes(q) ||
    s.description.toLowerCase().includes(q),

  sortModes: [
    {
      key: "sp",
      label: "cost",
      sort: bySpCostDesc,
    },
    {
      key: "alpha",
      label: "abc",
      sort: alphabeticalSkill,
    },
  ],

  filters: buildSkillFilters(),

  ItemCard: SkillCard,
  DetailView: SkillDetailView,
}

export { PRIMARY_STATS, STAT_LABELS }