import { useEffect, useState, type ComponentType, type ReactNode } from "react"
import CreatorBadge from "./CreatorBadge"
import "../styles/DetailPanel.scss"

export interface DetailPanelProps<T> {
  item: T | null
  DetailView: ComponentType<{ item: T }>
  empty?: ReactNode
  emptyText?: string
  className?: string
  adminViewMode?: boolean
  adopting?: boolean
  onAdoptIntoSystem?: () => Promise<void>
}

export default function DetailPanel<T>({
  item,
  DetailView,
  empty,
  emptyText = "Select an item to view its details.",
  className = "",
  adminViewMode = false,
  adopting = false,
  onAdoptIntoSystem,
}: DetailPanelProps<T>) {
  const [adoptionError, setAdoptionError] = useState<string | null>(null)

  const itemId = item ? (item as any).id : null

  useEffect(() => {
    setAdoptionError(null)
  }, [itemId])

  if (!item) {
    return (
      <div className={`detail-panel is-empty ${className}`.trim()}>
        {empty ?? <p>{emptyText}</p>}
      </div>
    )
  }

  const anyItem = item as any
  const createdBy: string | undefined = anyItem?.created_by
  const creatorTag: string | null | undefined = anyItem?.creator_tag
  const isSystemContent = createdBy === "system"

  const handleAdopt = async () => {
    if (
      !adminViewMode ||
      !onAdoptIntoSystem ||
      adopting ||
      isSystemContent
    ) {
      return
    }

    const confirmed = window.confirm(
      "Adopt this content into the system?"
    )

    if (!confirmed) return

    setAdoptionError(null)

    try {
      await onAdoptIntoSystem()
    } catch (error) {
      console.error(
        "Could not adopt catalog content into the system",
        error
      )

      setAdoptionError(
        error instanceof Error
          ? error.message
          : "The content could not be adopted into the system."
      )
    }
  }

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

      {adminViewMode && onAdoptIntoSystem && !isSystemContent && (
        <div>
          <button
            type="button"
            className="skill-detail-view-toggle"
            onClick={() => void handleAdopt()}
            disabled={adopting}
          >
            {adopting ? "Adopting…" : "Adopt into System"}
          </button>

          {adoptionError && (
            <p
              className="skill-detail-section-text"
              role="alert"
            >
              {adoptionError}
            </p>
          )}
        </div>
      )}
    </div>
  )
}