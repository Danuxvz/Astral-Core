import type { DraftContentType } from "./Draft"

export interface CreatorNavItem {
  type: DraftContentType
  title: string
  description: string
  color: string
  href: string
}