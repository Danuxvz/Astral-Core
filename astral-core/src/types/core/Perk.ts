import type { BaseContent } from "./Content"

/**
 * - `Perk` — the default. No type tag is shown.
 * - `Desventaja` — negative origin perk (Agotado, Paria, Vulnerabilidad Elemental).
 *   Shown with a red tag.
 * - `Restricción` — grants a new restriction a character can attach to a skill
 *   (from the rulebook, e.g. Call of the Hive). Lives in its own catalog,
 *   not on the main perks page.
 */
export type PerkType = "Perk" | "Desventaja" | "Restricción"

export interface Perk extends BaseContent {
  tier: number
  perk_type: PerkType
  slot_bonus?: string
  icon: string
  astral_core_id?: string | null
}