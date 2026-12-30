import type { ModuleCategory, RangeDefenseType } from "./Module"

export interface ModuleDraftPayload {
  moduleId: string
  name: string
  icon: string
  iconTint: boolean
  moduleType: ModuleCategory
  tier: number
  rangeType: string
  rangeValue: string
  rangeDefenseType?: RangeDefenseType | ""
  invocationNpcId?: string | null
  duration: string
  element: string
  timing: string
  /** Origin catalogue membership; overlays are edited separately. */
  catalogId: string | null
  description: string
  tags?: string[]
  costTagSlug?: string | null
  costValue?: string
  isPublished: boolean
}
