export type ContentType =
  | "module"
  | "skill"
  | "perk"
  | "job"
  | "item"
  | "tag"
  | "catalog"
  | "astral_core"
  | "character"

export type ContentStatus =
  | "active"
  | "hidden"
  | "flagged"
  | "removed"

export interface BaseContent {
  id: string
  created_by: string
  creator_tag?: string

  name: string
  description: string
  contentType: ContentType
  tags?: string[]

  /** Publication state. `active` (default) = public; `hidden` = owner-only. */
  status?: ContentStatus
  isDraft?: boolean
}