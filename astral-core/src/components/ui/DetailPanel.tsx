import type { ComponentType, ReactNode } from "react"
import CreatorBadge from "./CreatorBadge"
import "../styles/DetailPanel.scss"

export interface DetailPanelProps<T> {
  item: T | null
  DetailView: ComponentType<{ item: T }>
  empty?: ReactNode
  emptyText?: string
  className?: string
}

export default function DetailPanel<T>({
  item,
  DetailView,
  empty,
  emptyText = "Select an item to view its details.",
  className = "",
}: DetailPanelProps<T>) {
  if (!item) {
    return (
      <div className={`detail-panel is-empty ${className}`.trim()}>
        {empty ?? <p>{emptyText}</p>}
      </div>
    )
  }

  // Content items all expose created_by + creator_tag. Cast so the generic
  // panel works without constraining T to BaseContent.
  const anyItem = item as any
  const createdBy: string | undefined = anyItem?.created_by
  const creatorTag: string | null | undefined = anyItem?.creator_tag

  return (
    <div className={`detail-panel ${className}`.trim()}>
      <DetailView item={item} />
      {createdBy && (
        <CreatorBadge
          createdBy={createdBy}
          creatorTag={creatorTag}
          variant="detail"
        />
      )}
    </div>
  )
}