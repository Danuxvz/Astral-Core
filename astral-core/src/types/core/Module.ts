import type { BaseContent } from "./Content"

export type ModuleCategory = "effect" | "range" | "special"
export type RangeDefenseType = "magical_req" | "physical_req" | "mixed_req"
export type ModuleVariantType = "catalog" | "none" | "abyssal" | "legacy"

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

/**
 * A module family is a conceptual module shared by separately editable variants.
 * Each variant has its own id, tags, icon tint and optional catalog association.
 * `legacy` is reserved for pre-variant IDs so old character/skill references
 * remain valid after the variant migration.
 */
export interface Module extends BaseContent {
  tier: number
  module_type: ModuleCategory
  icon: string
  icon_tint?: boolean
  module_family_id?: string
  catalog_id?: string | null
  variant_type?: ModuleVariantType
  cost_tag?: string | null
  cost_value?: string | null
  range_type?: string
  range_value?: number | string
  duration?: string
  element?: Element
  timing?: ModuleTiming
}

export interface ModuleRestriction {
  id: string
  module_id: string
  restriction: string
  sp_discount?: number
}
