import type { BaseContent } from "./Content"

export type PerkType = "Perk" | "Restricción"

export interface Perk extends BaseContent {
  tier: number
  perk_type: PerkType
  icon: string
  astral_core_id?: string | null

  slots_bonus?: number
  /** Optional catalog job automatically granted while this perk is owned. */
  granted_job_id?: string | null
  /** Named perk whose module slots this perk increases (transformacion/gimmick/scope). */
  module_slots_target?: string | null
  /** Number of extra module slots granted to module_slots_target. */
  module_slots_bonus?: number | null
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
  grantedJobId?: string | null
  moduleSlotsTarget?: string | null
  moduleSlotsBonus?: string
}
