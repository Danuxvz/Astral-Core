import type { Alignable } from "../core/Alignment"
import type { BaseContent } from "../core/Content"
import type { CatalogStatTree } from "./StatTree"

export interface Catalog extends BaseContent, Alignable {
  modules: string[]
  perks: string[]
  color?: string | null
  icon?: string | null
  alignment_position?: number | null
  is_central?: boolean
  /** Shared, editable graph of stat upgrades for this entire constellation. */
  stat_tree?: CatalogStatTree | null
}
