import { useState, type ComponentType, type ReactNode } from "react"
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
    if (!onAdoptIntoSystem || adopting || isSystemContent) return

    const confirmed = window.confirm(
      "Adopt this content into the system? Its creator identity will be changed to Sistema."
    )

    if (!confirmed) return

    setAdoptionError(null)

    try {
      await onAdoptIntoSystem()
    } catch (error) {
      console.error("Could not adopt catalog content into the system", error)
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

      {adminViewMode && onAdoptIntoSystem && (
        <div className="catalog-admin-adoption">
          <button
            type="button"
            className="catalog-admin-adopt-button"
            onClick={() => void handleAdopt()}
            disabled={adopting || isSystemContent}
          >
            {adopting
              ? "Adopting…"
              : isSystemContent
                ? "Already system content"
                : "Adopt into System"}
          </button>

          {adoptionError && (
            <p className="catalog-admin-adoption-error" role="alert">
              {adoptionError}
            </p>
          )}
        </div>
      )}
    </div>
  )
}