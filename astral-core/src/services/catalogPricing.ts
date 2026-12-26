import type { Catalog } from "../types/Types"

export type CatalogPricingCategory = "module" | "skill" | "perk" | "class"

/**
 * Extensible price modifiers. Perks and other content can supply these later
 * without changing the base catalog pricing rules.
 */
export interface CatalogPricingModifier {
  id: string
  appliesTo: CatalogPricingCategory | "all"
  catalogIds?: string[]
  multiplier?: number
  flatDiscount?: number
  percentDiscount?: number
}

const ALIGNMENT_MULTIPLIERS: Record<0 | 1 | 2 | 3, number> = {
  0: 0.5,
  1: 1,
  2: 1.5,
  3: 2,
}

function sortedRingCatalogs(catalogs: Catalog[]): Catalog[] {
  return catalogs
    .filter((catalog) => catalog.is_central !== true)
    .sort((a, b) =>
      (a.alignment_position ?? 999) - (b.alignment_position ?? 999) ||
      a.name.localeCompare(b.name),
    )
}

/** Returns the shortest ring distance, with the central constellation at distance 3. */
export function getConstellationDistance(
  sourceCatalogId: string,
  characterCatalogId: string,
  catalogs: Catalog[],
  characterAlignmentPosition?: number | null,
): 0 | 1 | 2 | 3 {
  if (sourceCatalogId === characterCatalogId) return 0

  const source = catalogs.find((catalog) => catalog.id === sourceCatalogId)
  const character = catalogs.find((catalog) => catalog.id === characterCatalogId)
  if (!source || !character) return 3
  if (source.is_central === true || character.is_central === true) return 3

  const ring = sortedRingCatalogs(catalogs)
  if (ring.length < 2) return 3

  // A character keeps the alignment number copied at creation. Do not silently
  // move its alignment if the catalog's ordering changes later. The normal
  // catalog positions are sequential around the wheel, so modulo ring length
  // handles the wrap from the last constellation back to the first.
  const sourcePosition = typeof source.alignment_position === "number"
    ? source.alignment_position
    : Number.NaN
  const rawCharacterPosition = characterAlignmentPosition ?? character.alignment_position
  const characterPosition = typeof rawCharacterPosition === "number"
    ? rawCharacterPosition
    : Number.NaN
  let sourceIndex = ring.findIndex((catalog) => catalog.id === sourceCatalogId)
  let characterIndex = ring.findIndex((catalog) => catalog.id === characterCatalogId)

  if (Number.isFinite(sourcePosition) && Number.isFinite(characterPosition)) {
    sourceIndex = ((sourcePosition % ring.length) + ring.length) % ring.length
    characterIndex = ((characterPosition % ring.length) + ring.length) % ring.length
  }
  if (sourceIndex < 0 || characterIndex < 0) return 3

  const directDistance = Math.abs(sourceIndex - characterIndex)
  const circularDistance = Math.min(directDistance, ring.length - directDistance)
  return Math.min(3, circularDistance) as 0 | 1 | 2 | 3
}

export function getAlignmentMultiplier(distance: 0 | 1 | 2 | 3): number {
  return ALIGNMENT_MULTIPLIERS[distance]
}

export function calculateCatalogItemPrice(input: {
  tier: number
  catalogId: string
  characterAlignmentCatalogId?: string | null
  characterAlignmentPosition?: number | null
  catalogs: Catalog[]
  category?: CatalogPricingCategory
  modifiers?: CatalogPricingModifier[]
}): number | null {
  const {
    tier,
    catalogId,
    characterAlignmentCatalogId,
    characterAlignmentPosition,
    catalogs,
    category = "module",
    modifiers = [],
  } = input

  if (!Number.isFinite(tier) || tier < 0) return null

  // Modules and skills have fixed base prices. Alignment affects other catalog
  // purchases, but does not change module prices or skill/SP costs. Explicit
  // perk/restriction modifiers still apply below.
  let price = tier
  if (category !== "module" && category !== "skill") {
    if (!characterAlignmentCatalogId) return null
    const distance = getConstellationDistance(
      catalogId,
      characterAlignmentCatalogId,
      catalogs,
      characterAlignmentPosition,
    )
    price *= getAlignmentMultiplier(distance)
  }

  for (const modifier of modifiers) {
    if (modifier.appliesTo !== "all" && modifier.appliesTo !== category) continue
    if (modifier.catalogIds?.length && !modifier.catalogIds.includes(catalogId)) continue
    if (Number.isFinite(modifier.multiplier)) price *= Math.max(0, modifier.multiplier as number)
    if (Number.isFinite(modifier.percentDiscount)) {
      price *= 1 - Math.min(100, Math.max(0, modifier.percentDiscount as number)) / 100
    }
    if (Number.isFinite(modifier.flatDiscount)) price -= modifier.flatDiscount as number
  }

  // Prices in this system round upward unless a future rule explicitly says otherwise.
  return Math.max(0, Math.ceil(price))
}
