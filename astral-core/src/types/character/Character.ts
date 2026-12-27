import type { Alignable } from "../core/Alignment"
import type { BaseContent } from "../core/Content"
import type { Element } from "../core/Module"

/** A private, user-owned character sheet rather than a catalog content entry. */
export interface Character extends Omit<BaseContent, "contentType">, Alignable {
  contentType: "character"
  user_id: string | null
  image_url?: string
  characterNotes?: string
  /** Optional roster group. Null means the character is ungrouped. */
  group_id?: string | null
  /** User-controlled ordering within the roster group. */
  roster_order?: number
  /** The Astral Core selected during character creation. */
  initial_astral_core_id?: string | null
  /** The constellation that owns the initial Astral Core. */
  alignment_catalog_id?: string | null
  /** Snapshot of the owning constellation's alignment position at creation. */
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
  /** Stable ordering within the character's Skills tab. */
  sort_order?: number
  /** SP charged to this character for this skill, including character-specific multipliers. */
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
  /** Catalog from which this module was purchased or initially granted. */
  catalog_id?: string | null
  /** CG actually spent. Initial-core grants have a cost of zero. */
  purchase_cost?: number | null
  /** Distinguishes paid shop acquisitions from free starting-core grants. */
  is_purchase?: boolean
}

export interface CharacterConstellationProgress {
  id: string
  character_id: string
  catalog_id: string
  /** Total CG invested into this constellation through module and class purchases. */
  cg_invested: number
}

export interface CharacterItem {
  id: string
  character_id: string
  item_id: string
  quantity: number
  equipped: boolean
  /** Character-specific equipment label; does not alter the catalog definition. */
  name_override?: string | null
  /** Character-specific equipment description; does not alter the catalog definition. */
  description_override?: string | null
  /** User-controlled ordering within the item's inventory category. */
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
  /** Optional catalog link; manually entered character jobs may leave this null. */
  job_id?: string | null
  title: string
  effect: string
  custom_effect: boolean
  reputation: number
  /** Identifies a job automatically granted by an acquired perk. */
  source_perk_id?: string | null
}

export interface CharacterPerk {
  id: string
  character_id: string
  perk_id: string
  /** Constellation used to earn the perk/restriction in the Laboratory. */
  catalog_id?: string | null
  /** Astral Core class that contains this perk. */
  astral_core_id?: string | null
  /** Levels permanently committed to this perk. Class-unlock rewards use 0. */
  level_cost?: number | null
  /** The two elements selected for perks such as Vulnerabilidad elemental. */
  selected_elements?: Element[] | null
}

/** A module assigned to a module-slot perk in the character's Self Core. */
export interface CharacterPerkModule {
  id: string
  character_id: string
  character_perk_id: string
  module_id: string
  /** Exact owned copy selected, preserving its source catalog color. */
  character_module_id?: string | null
  position: number
}

export interface CharacterUnlockedCore {
  id: string
  character_id: string
  astral_core_id: string
  catalog_id: string
  /** CG paid to unlock this class. The starting class is implicit and free. */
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
