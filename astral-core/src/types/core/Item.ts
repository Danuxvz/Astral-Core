import type { BaseContent } from "./Content"
import type { Module } from "./Module"
import type { SkillWithModules } from "./Skill"

export type ItemType = "equipment" | "consumable" | "component"

export interface ItemPassiveEffect {
  id: string
  title: string
  description: string
}

export interface Item extends BaseContent {
  item_type: ItemType
  icon: string

  /** Hydrated passive effects. `passive_effects` is retained for legacy rows. */
  passive_effects_data?: ItemPassiveEffect[]
  passive_effects?: string

  /** Hydrated relation IDs; the database stores links in item_skills/item_modules. */
  skill_ids?: string[]
  skill_id?: string
  module_ids?: string[]

  /** Hydrated relations for catalog and editor display. */
  skills?: SkillWithModules[]
  modules?: Module[]
}

export interface ItemDraftPayload {
  itemId: string
  name: string
  description: string
  itemType: ItemType
  icon: string
  passiveEffects: ItemPassiveEffect[]
  skillIds: string[]
  moduleIds: string[]
  isPublished: boolean
}
