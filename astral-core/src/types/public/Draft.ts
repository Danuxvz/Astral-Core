import type { ContentType } from "../core/Content"

export type DraftContentType = Exclude<ContentType, "catalog">

export interface DraftRecord {
  id: string
  type: DraftContentType
  user_id: string
  payload: unknown
  published_id: string | null
  created_at: string
  updated_at: string
}