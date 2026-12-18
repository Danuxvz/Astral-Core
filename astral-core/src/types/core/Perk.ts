import type { BaseContent } from "./Content"

export type PerkType = "Perk" | "Restricción"

export interface Perk extends BaseContent {
  tier: number
  perk_type: PerkType
  icon: string
  astral_core_id?: string | null

  slots_bonus?: number
}


export interface PerkDraftPayload {
  perkId: string
  name: string
  description: string
  tier: number
  perkType: PerkType
  icon: string
  astralCoreId: string | null
  tags: string[]
  hasSlotBonus: boolean
  slotsBonus: string
  isPublished: boolean
}