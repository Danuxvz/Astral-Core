import type { BaseContent } from "./Content"

export interface Item extends BaseContent {
	item_type: "equipment" | "component"
	passive_effects?: string
	skill_id?: string
}