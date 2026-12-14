import type { BaseContent } from "./Content"
import type { StatKey } from "../character/Stats"
import type { Module } from "./Module"

export const BASE_SLOT_COUNT = 5
export const MAX_SKILL_RESTRICTIONS = 1

export interface Skill extends BaseContent {
  slots: number
  spCost: number
  epCost: number
  source: "core" | "item"
  stat_a: StatKey
  stat_b: StatKey
}

export interface SkillModule {
  id: string
  skill_id: string
  module_id: string
  position: number
  sp_cost: number
  module_restriction_id?: string
}

export interface SkillRestriction {
  skill_id: string
  restriction_id: string
}

export interface SkillRestrictionDef
  extends Omit<BaseContent, "contentType" | "tags"> {
  slots_bonus: number
  ep_cost: number
  no_passive?: boolean
  sort_order?: number
}

export interface SkillWithModules extends Skill {
  modules: (SkillModule & { module: Module })[]
  restriction_ids: string[]
  /** True when this entry is an unsaved draft, not a published row. */
  isDraft?: boolean
}

export interface SkillDraftPayload {
  /** The id the skill will carry when saved. Stable across draft sessions. */
  skillId: string
  name: string
  description: string
  statA: StatKey
  statB: StatKey
  moduleIds: (string | null)[]
  restrictionIds: string[]
}