import type { ComponentType, ReactNode } from "react"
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
  return (
    <div className={`detail-panel ${className}`.trim()}>
      <DetailView item={item} />
    </div>
  )
}