export type ContentType =
  | "module"
  | "skill"
  | "perk"
  | "job"
  | "item"
  | "tag"
  | "catalog"
  | "astral_core"

export interface BaseContent {
  id: string
  created_by: string
  creator_tag?: string

  name: string
  description: string
  contentType: ContentType
  tags?: string[]
}