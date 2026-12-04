import type { BaseContent } from "./Content"

export interface Skill extends BaseContent {
	slots: number
	spCost: number
	epCost: number

	source: "core" | "item"
}

export interface SkillModule {
	id: string
	skill_id: string
	module_id: string
	position: number
	sp_cost: number
	module_restriction_id?: string
}

export interface SkillRestriction {
  skill_id: string
  restriction_id: string
}