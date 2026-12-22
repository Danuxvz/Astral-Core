import type { BaseContent } from "../core/Content"
import type { StatKey } from "../character/Stats"

export interface StatUpgrade {
  stat: StatKey | "any"
  value: number
}

export interface UnlockRewardsConfig {
  creation_module_ids: string[]
  unlock_module_ids: string[]
  unlock_perk_id: string | null
}

export interface AstralCore extends BaseContent {
  catalog_id?: string | null
  icon?: string
  sort_order?: number
  unlock_rewards?: string | null
  unlock_rewards_config?: UnlockRewardsConfig | null
  stat_upgrades?: Record<string, StatUpgrade[]> | null
}
