import type { BaseContent, ContentStatus } from "./Content"

export type ModuleCategory = "effect" | "range" | "special"
export type RangeDefenseType = "magical_req" | "physical_req" | "mixed_req"

export type RangeType =
  | "target" | "projectile" | "invocation" | "area" | "infusion"
  | "touch" | "self" | "line" | "cone" | "targeted" | "ray" | "aura"

export type ModuleTiming =
  | "skill_scope"
  | "on_activation"
  | "on_EP_use"
  | "on_turn_end"
  | "on_turn_start"
  | "on_damage"
  | "on_reaction"
  | "on_miss"

export type Element =
  | "physical" | "fire" | "ice" | "wind" | "lightning"
  | "earth" | "dark" | "light" | "psychic" | "heal"

export interface ModuleVariantOverrides {
  name?: string
  description?: string
  tier?: number
  module_type?: ModuleCategory
  icon?: string
  icon_tint?: boolean
  cost_tag?: string | null
  cost_value?: string | null
  range_type?: string | null
  range_value?: number | string | null
  duration?: string | null
  element?: Element | null
  timing?: ModuleTiming | null
  status?: ContentStatus
}

/** A constellation-specific overlay; it never creates another modules row. */
export interface ModuleVariant {
  module_id: string
  catalog_id: string
  overrides: ModuleVariantOverrides
  extra_tags: string[]
  removed_tags: string[]
  updated_at?: string
}

/** An Item-context overlay, independent of constellation Catalogs. */
export interface ItemModuleVariant {
  module_id: string
  overrides: ModuleVariantOverrides
  extra_tags: string[]
  removed_tags: string[]
  updated_at?: string
}

/** One canonical record per conceptual module. */
export interface Module extends BaseContent {
  tier: number
  module_type: ModuleCategory
  icon: string
  icon_tint?: boolean
  cost_tag?: string | null
  cost_value?: string | null
  range_type?: string | null
  range_value?: number | string | null
  duration?: string | null
  element?: Element | null
  timing?: ModuleTiming | null
  /** Original constellation used as the default catalogue presentation. */
  origin_catalog_id?: string | null
  variants?: ModuleVariant[]
  /** Runtime-only Item overlay used by Component items and Item-source Skills; never creates a Catalog. */
  item_only_variant?: ItemModuleVariant | null
  /** Runtime-only source selection for a module chosen from a constellation. */
  source_catalog_id?: string | null
  /** Runtime-only selection marker for the standalone Item version. */
  source_item_variant?: boolean
  /** Published NPC linked to a range module whose range_type is invocation. */
  invocation_npc_id?: string | null
}

export interface ModuleRestriction {
  id: string
  module_id: string
  restriction: string
  sp_discount?: number
}
