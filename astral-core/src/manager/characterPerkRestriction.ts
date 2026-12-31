import type { CharacterPerk } from "../types/Types"

export type CharacterPerkRestrictionSource = "builtin" | "perk"

/** Resolve either storage representation to the identifier consumed by the UI and rules. */
export function getCharacterPerkRestrictionId(
  owned: Pick<CharacterPerk, "selected_restriction_id" | "selected_restriction_key">,
): string | null {
  return owned.selected_restriction_key ?? owned.selected_restriction_id ?? null
}

/**
 * Built-in restriction definitions use stable text IDs and are not rows in `perks`.
 * Restriction perks, on the other hand, are UUID-backed references to `perks.id`.
 */
export function getCharacterPerkRestrictionPatch(
  restrictionId: string | null | undefined,
  source: CharacterPerkRestrictionSource,
): Pick<CharacterPerk, "selected_restriction_id" | "selected_restriction_key"> {
  const value = restrictionId || null
  return source === "builtin"
    ? { selected_restriction_id: null, selected_restriction_key: value }
    : { selected_restriction_id: value, selected_restriction_key: null }
}
