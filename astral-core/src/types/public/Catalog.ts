import type { Alignable } from "../core/Alignment"
import type { BaseContent } from "../core/Content"

export interface Catalog extends BaseContent, Alignable {
  modules: string[]
  perks: string[]
  color?: string | null
}