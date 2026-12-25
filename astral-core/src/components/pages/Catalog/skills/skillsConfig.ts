import type {
  CatalogBrowserConfig,
  FilterDef,
  FilterOption,
  StatKey,
  SkillWithModules,
} from "../../../../types/Types"
import { useSkillStore } from "../../../../db/store/SkillStore"
import SkillCard from "./SkillCard"
import SkillDetailView from "./SkillDetailView"

const STAT_LABELS: Partial<Record<StatKey, string>> = {
  mig: "MIG", dex: "DEX", wlp: "WLP", int: "INT", stl: "STL",
  hp: "HP", ep: "EP", df: "DF", dm: "DM", impr: "IMPR",
  mov: "MOV", atk: "ATK", dmg: "DMG", equip: "EQUIP",
}

const PRIMARY_STATS: StatKey[] = ["mig", "dex", "wlp", "int", "stl"]

function spOptions(items: SkillWithModules[]): FilterOption[] {
  const set = new Set<number>()
  for (const skill of items) if (typeof skill.spCost === "number") set.add(skill.spCost)
  return [...set].sort((a, b) => a - b).map((value) => ({ value, label: `${value} SP` }))
}

function statOptions(items: SkillWithModules[]): FilterOption[] {
  const set = new Set<string>()
  for (const skill of items) {
    if (skill.stat_a) set.add(skill.stat_a)
    if (skill.stat_b) set.add(skill.stat_b)
  }
  return [...set].sort().map((key) => ({ value: key, label: STAT_LABELS[key as StatKey] ?? key }))
}

export function buildSkillFilters(): FilterDef<SkillWithModules>[] {
  return [
    {
      key: "sp",
      label: "Coste SP",
      options: spOptions,
      match: (skill, values) => values.includes(skill.spCost),
    },
    {
      key: "stat",
      label: "Stat",
      options: statOptions,
      match: (skill, values) => values.includes(skill.stat_a) || values.includes(skill.stat_b),
    },
  ]
}

function bySpCostDesc(a: SkillWithModules, b: SkillWithModules): number {
  return b.spCost - a.spCost || a.name.localeCompare(b.name)
}

function alphabeticalSkill(a: SkillWithModules, b: SkillWithModules): number {
  return a.name.localeCompare(b.name)
}

async function loadCatalogSkills(): Promise<SkillWithModules[]> {
  await useSkillStore.getState().loadCatalogSkills(true)
  return useSkillStore.getState().catalogSkills
}

export const catalogSkillsConfig: CatalogBrowserConfig<SkillWithModules> = {
  collection: "skills",
  title: "Skills",
  subtitle: "Habilidades creadas por la comunidad de Astral Core.",
  load: loadCatalogSkills,
  getId: (skill) => skill.id,
  searchMatch: (skill, query) =>
    skill.name.toLowerCase().includes(query) ||
    skill.description.toLowerCase().includes(query),
  sortModes: [
    { key: "sp", label: "cost", sort: bySpCostDesc },
    { key: "alpha", label: "abc", sort: alphabeticalSkill },
  ],
  filters: buildSkillFilters(),
  ItemCard: SkillCard,
  DetailView: SkillDetailView,
  subscribeItems: (listener) =>
    useSkillStore.subscribe((state, previous) => {
      if (state.catalogSkills !== previous.catalogSkills) listener()
    }),
  getItemsSnapshot: () => useSkillStore.getState().catalogSkills,
}

export { PRIMARY_STATS, STAT_LABELS }
