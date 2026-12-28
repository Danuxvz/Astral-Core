import type { ContentType } from "../core/Content"

/** Character Manager drafts stay separate from Studio skill drafts. */
export type DraftContentType = ContentType | "character_skill"

export interface DraftRecord {
  id: string
  type: DraftContentType
  user_id: string
  payload: unknown
  published_id: string | null
  created_at: string
  updated_at: string
}
