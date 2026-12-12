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

  // Range-only
  range_type?: RangeType
  range_value?: number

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