import type { ContentType } from "../core/Content"

export type ContentStatus =
  | "active"
  | "hidden"
  | "flagged"
  | "removed"

export interface PublishedMeta {
  status: ContentStatus

  upvotes_count: number
  reports_count: number

  created_at: string
  updated_at: string
}

export type PublicContent<T> = T & PublishedMeta

export interface ContentInteractionBase {
  id: string
  user_id: string

  entity_type: ContentType | "character"
  entity_id: string

  created_at: string
}

export interface ContentVote extends ContentInteractionBase {
  value: 1 | -1
}

export interface ContentReport extends ContentInteractionBase {
  reason:
    | "spam"
    | "inappropriate"
    | "copyright"
    | "abuse"
    | "other"
  comment?: string
  status?: "pending" | "reviewed" | "dismissed"
}

export interface ContentBookmark extends ContentInteractionBase {}