import type { BaseContent } from "./Content"

export type ModuleCategory = "effect" | "range" | "special"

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

export interface Module extends BaseContent {
  tier: number
  module_type: ModuleCategory
  icon: string

  /** Tint the icon's white regions to the associated constellation's color. */
  icon_tint?: boolean

  /** Slug for the restriction-category tag identifying this module's cost. */
  cost_tag?: string | null

  // Range-only — `range_type` accepts custom strings beyond the RangeType union
  range_type?: string
  range_value?: number | string

  // Effect-only
  duration?: string
  element?: Element

  // Special-only
  timing?: ModuleTiming
}

export interface ModuleRestriction {
  id: string
  module_id: string
  restriction: string
  sp_discount?: number
}