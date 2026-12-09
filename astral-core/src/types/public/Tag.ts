import type { BaseContent } from "../core/Content"


export interface Tag extends Omit<BaseContent, "tags" | "contentType"> {
  slug: string
  wiki_slug?: string | null
  category?: string | null
  bg_color?: string | null
  text_color?: string | null
  sort_order?: number
}

export interface WikiPage {
  id: string
  slug: string
  title: string
  content: string
  category?: string | null
  updated_at: string
}