import type { BaseContent } from "./Content"
import type { Module } from "./Module"
import type { SkillWithModules } from "./Skill"
import type { StatKey } from "../character/Stats"

export type ItemType = "equipment" | "consumable" | "component"

export interface ItemPassiveEffect {
  id: string
  title: string
  description: string
}

/** Catalog-level stat bonuses; applied once for each equipped character-owned copy. */
export interface ItemStatModifier {
  id: string
  stat: StatKey
  value: number
}

export interface Item extends BaseContent {
  item_type: ItemType
  icon: string
  passive_effects_data?: ItemPassiveEffect[]
  passive_effects?: string
  skill_ids?: string[]
  skill_id?: string
  module_ids?: string[]
  skills?: SkillWithModules[]
  modules?: Module[]
  stat_modifiers_data?: ItemStatModifier[]
}

export interface ItemDraftPayload {
  itemId: string
  name: string
  description: string
  itemType: ItemType
  icon: string
  passiveEffects: ItemPassiveEffect[]
  statModifiers: ItemStatModifier[]
  skillIds: string[]
  moduleIds: string[]
  isPublished: boolean
}
