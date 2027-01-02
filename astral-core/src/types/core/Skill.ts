import type { BaseContent } from "./Content"
import type { StatKey } from "../character/Stats"
import type { Module } from "./Module"

export const BASE_SLOT_COUNT = 5
export const MAX_SKILL_RESTRICTIONS = 1
export const MASOQUISTA_MAX_SKILL_RESTRICTIONS = 2

export interface Skill extends BaseContent {
  slots: number
  spCost: number
  epCost: number
  source: "core" | "item"
  stat_a: StatKey
  stat_b: StatKey
  invocation_inherit_stats?: boolean
  invocation_inherit_skills?: boolean
}

export interface SkillModule {
  id: string
  skill_id: string
  module_id: string
  position: number
  sp_cost: number
  module_restriction_id?: string
  /** Constellation overlay selected for this use of the shared module. */
  catalog_id?: string | null
  /** Selects the standalone Item overlay instead of a constellation version. */
  item_variant?: boolean
}

export interface SkillRestriction { skill_id: string; restriction_id: string }

export interface SkillRestrictionDef extends Omit<BaseContent, "contentType" | "tags"> {
  slots_bonus: number
  ep_cost: number
  no_passive?: boolean
  sort_order?: number
}

export interface SkillWithModules extends Skill {
  modules: (SkillModule & { module: Module })[]
  restriction_ids: string[]
}

export interface SkillDraftPayload {
  skillId: string
  name: string
  description: string
  statA: StatKey
  statB: StatKey
  moduleIds: (string | null)[]
  moduleCatalogIds?: (string | null)[]
  /** Per-slot selection of the standalone Item version. */
  moduleItemVariants?: boolean[]
  /** Context for restoring drafts created in the Item-skill editor. */
  source?: "core" | "item"
  restrictionIds: string[]
}
