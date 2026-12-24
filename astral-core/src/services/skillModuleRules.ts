import type { Module } from "../types/core/Module"
import type { StatKey } from "../types/character/Stats"
import { getStatFromRequirementTag } from "./moduleTagRules"

export type SkillDamageType = "physical" | "magical"

/**
 * The first range module, in slot order, determines the skill's displayed
 * physical/magical type. A mixed or untagged first range module has no icon.
 */
export function getSkillDamageType(
  modules: readonly (Module | null | undefined)[]
): SkillDamageType | null {
  const firstRange = modules.find(
    (module): module is Module => Boolean(module && module.module_type === "range")
  )
  if (!firstRange) return null

  const tags = new Set(
    (firstRange.tags ?? []).map((tag) => tag.trim().toLowerCase())
  )
  if (tags.has("physical")) return "physical"
  if (tags.has("magical")) return "magical"
  return null
}

/**
 * Collect distinct primary-stat requirements from modules in slot order.
 * Repeated requirements count once; order determines stat A then stat B.
 */
export function getSkillStatRequirements(
  modules: readonly (Module | null | undefined)[]
): StatKey[] {
  const requirements: StatKey[] = []
  const seen = new Set<StatKey>()

  for (const module of modules) {
    if (!module) continue
    for (const tag of module.tags ?? []) {
      const stat = getStatFromRequirementTag(tag)
      if (!stat || seen.has(stat)) continue
      seen.add(stat)
      requirements.push(stat)
    }
  }

  return requirements
}


/**
 * Sum numeric EP costs declared by selected modules. The normal module editor
 * stores typed costs in cost_tag/cost_value; the tags-array check also keeps
 * compatibility with modules that carry ep_cost directly as a tag.
 */
export function getSkillModuleEpCost(
  modules: readonly (Module | null | undefined)[]
): number {
  let total = 0

  for (const module of modules) {
    if (!module) continue

    const hasEpCost =
      module.cost_tag?.trim().toLowerCase() === "ep_cost" ||
      (module.tags ?? []).some((tag) => tag.trim().toLowerCase() === "ep_cost")
    if (!hasEpCost) continue

    const rawValue = module.cost_value?.trim() ?? ""
    if (!rawValue) continue

    const value = Number(rawValue)
    if (Number.isFinite(value) && value > 0) total += value
  }

  return Math.round(total * 100) / 100
}
