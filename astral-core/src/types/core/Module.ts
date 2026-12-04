import type { BaseContent } from "./Content"

export interface Module extends BaseContent {
	tier: number
	module_type: string
	icon: string

	range_tag?: string
	range_value?: number
	effect_tag?: string
	effect_value?: number
	duration?: string
}

export interface ModuleRestriction {
	id: string
	module_id: string
	restriction: string
	sp_discount?: number
}