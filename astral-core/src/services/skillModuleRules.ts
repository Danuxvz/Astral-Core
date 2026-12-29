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
  if (tags.has("physical_req") || tags.has("physical")) return "physical"
  if (tags.has("magical_req") || tags.has("magical")) return "magical"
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

function parseEpAmount(raw: string | null | undefined): number | null {
  if (!raw) return null
  // ModuleEditor stores the value as text. Accept signed numbers and optional
  // EP suffixes, including decimal commas.
  const match = raw.trim().match(/^([+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+))\s*(?:ep)?$/i)
  if (!match) return null

  const value = Number(match[1].replace(",", "."))
  return Number.isFinite(value) ? value : null
}

/**
 * Sum the signed EP adjustments declared by selected modules. New modules use
 * cost_tag/cost_value; legacy module descriptions may contain [[ep_cost:value]]
 * RichText tags. A structured EP field takes precedence to avoid counting the
 * same module cost twice if both representations are present.
 */
export function getSkillModuleEpCost(
  modules: readonly (Module | null | undefined)[]
): number {
  let total = 0

  for (const module of modules) {
    if (!module) continue

    const costTag = module.cost_tag?.trim().toLowerCase()
    const hasEpCost =
      costTag === "ep_cost" ||
      (module.tags ?? []).some((tag) => tag.trim().toLowerCase() === "ep_cost")

    if (hasEpCost) {
      const value = parseEpAmount(module.cost_value)
      if (value !== null) {
        total += value
        continue
      }
    }

    // Backward compatibility for modules that encoded EP adjustments directly
    // in their rich-text description, e.g. [[ep_cost:-1]].
    const inlineCosts = module.description.matchAll(
      /\[\[\s*ep_cost\s*:\s*([^\]|]+)(?:\|[^\]]*)?\]\]/gi
    )
    for (const match of inlineCosts) {
      const value = parseEpAmount(match[1])
      if (value !== null) total += value
    }
  }

  return Math.round(total * 100) / 100
}
