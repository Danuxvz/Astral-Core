import type { BaseContent } from "../core/Content"
import type { StatKey } from "../character/Stats"

/**
 * One step on a stat tree. `stat === "any"` means the player can pick
 * whichever stat they want — displayed as "Stat Up!" in the UI.
 */
export interface StatUpgrade {
  stat: StatKey | "any"
  value: number
}

export interface AstralCore extends BaseContent {
  catalog_id?: string | null
  icon?: string
  sort_order?: number
  unlock_rewards?: string | null

  stat_upgrades?: Record<string, StatUpgrade[]> | null
}