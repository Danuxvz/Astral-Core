import type { BaseContent } from "./Content"

export interface Job extends BaseContent {
	effects: string
	expert: boolean
}