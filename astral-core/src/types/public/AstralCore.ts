import type { BaseContent } from "../core/Content"

/**
 * An astral core groups perks and lives inside a constellation.
 * `catalog_id` may be null for standalone astral cores (none exist yet,
 * but the type allows for future ones).
 */
export interface AstralCore extends BaseContent {
  catalog_id?: string | null
  icon?: string
  sort_order?: number
}