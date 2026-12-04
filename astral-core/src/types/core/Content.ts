export type ContentType = "module" | "skill" | "perk" | "job" | "item"

export interface BaseContent {
	id: string
	created_by: string
	creator_tag?: string
	
	name: string
	description: string
	contentType: ContentType
	tags?: string[]
}