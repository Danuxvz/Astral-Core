import type { BaseContent } from "./Content"

export interface Job extends BaseContent {
  effects: string
  expert: boolean
  catalog_id?: string | null
}

export interface JobDraftPayload {
  jobId: string
  name: string
  description: string
  effects: string
  expert: boolean
  catalogId: string | null
  isPublished: boolean
}