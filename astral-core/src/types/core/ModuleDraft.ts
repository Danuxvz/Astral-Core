import type { ModuleCategory } from "./Module"

export interface ModuleDraftPayload {
  moduleId: string
  name: string
  icon: string
  iconTint: boolean
  moduleType: ModuleCategory
  tier: number
  rangeType: string
  rangeValue: string
  duration: string
  element: string
  timing: string
  catalogId: string | null
  description: string
  tags?: string[]
  costTagSlug?: string | null
  costValue?: string
  isPublished: boolean
}