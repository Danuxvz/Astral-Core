import type { BaseContent } from "./Content"


export interface Perk extends BaseContent {
	tier: number
	perk_type: "Perk"|"Restriction"
	slot_bonus?: string
	icon: string
}