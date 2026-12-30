import type { ContentType } from "../core/Content"

/** Character Manager drafts stay separate from Studio skill drafts. */
export type DraftContentType = ContentType | "character_skill" | "character" | "npc"

export interface DraftRecord {
  id: string
  type: DraftContentType
  user_id: string
  payload: unknown
  published_id: string | null
  /** Character-skill drafts share an ordering list with saved character skills. */
  sort_order?: number
  created_at: string
  updated_at: string
}
