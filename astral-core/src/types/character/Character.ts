import type { Alignable } from "../core/Alignment"
import type { BaseContent } from "../core/Content"
import type { Element } from "../core/Module"

/** A private, user-owned character sheet rather than a catalog content entry. */
export interface Character extends Omit<BaseContent, "contentType">, Alignable {
  contentType: "character"
  user_id: string | null
  image_url?: string
  characterNotes?: string
  group_id?: string | null
  roster_order?: number
  initial_astral_core_id?: string | null
  alignment_catalog_id?: string | null
  alignment_position?: number | null
}

export interface CharacterGroup {
  id: string
  user_id: string
  name: string
  sort_order: number
  created_at: string
}

export interface CharacterSkill {
  id: string
  character_id: string
  base_skill_id: string
  name_override?: string
  notes?: string
  sort_order?: number
  sp_cost?: number
  created_at: string
}

export interface CharacterSkillModule {
  id: string
  character_skill_id: string
  module_id: string
  position: number
  sp_cost: number
  module_restriction_id?: string
}

export interface CharacterSkillRestriction {
  id: string
  character_skill_id: string
  restriction_id: string
}

export interface CharacterModule {
  id: string
  character_id: string
  module_id: string
  source: "catalog" | "item" | "custom"
  source_id?: string
  catalog_id?: string | null
  purchase_cost?: number | null
  is_purchase?: boolean
}

export interface CharacterConstellationProgress {
  id: string
  character_id: string
  catalog_id: string
  cg_invested: number
}

export interface CharacterItem {
  id: string
  character_id: string
  item_id: string
  quantity: number
  equipped: boolean
  name_override?: string | null
  description_override?: string | null
  sort_order?: number | null
}

/** Device-local disclosure preferences for an inventory row. Never synced to Supabase. */
export interface CharacterInventoryUiState {
  character_id: string
  character_item_id: string
  details_open: boolean
}

export interface CharacterJob {
  id: string
  character_id: string
  job_id?: string | null
  title: string
  effect: string
  custom_effect: boolean
  reputation: number
  source_perk_id?: string | null
}

export interface CharacterPerk {
  id: string
  character_id: string
  perk_id: string
  catalog_id?: string | null
  astral_core_id?: string | null
  level_cost?: number | null
  selected_elements?: Element[] | null
  /** Restriction selected for perk-specific mechanics such as Gimmick. */
  selected_restriction_id?: string | null
}

export interface CharacterPerkModule {
  id: string
  character_id: string
  character_perk_id: string
  module_id: string
  character_module_id?: string | null
  position: number
}

export interface CharacterUnlockedCore {
  id: string
  character_id: string
  astral_core_id: string
  catalog_id: string
  cg_cost: number
}

export interface CharacterArchetype {
  id: string
  character_id: string
  archetype_id: string
}

export type CharacterGroupFilter = "all" | string

export type CharacterSection =
  | "summary"
  | "stats"
  | "skills"
  | "self-core"
  | "inventory"
  | "laboratory"
