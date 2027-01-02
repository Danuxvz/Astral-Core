import { useEffect, useState, type ComponentType, type ReactNode } from "react"
import CreatorBadge from "./CreatorBadge"
import "../styles/DetailPanel.scss"
import "../styles/ItemRpValues.scss"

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
  const isCatalogItem = anyItem?.item_type === "equipment" || anyItem?.item_type === "consumable" || anyItem?.item_type === "component"
  const rpCost = Number(anyItem?.rp_cost ?? 0)
  const rpMerit = Number(anyItem?.rp_merit ?? 0)
  const hasRpValues = isCatalogItem && (rpCost > 0 || rpMerit > 0)
  const hasFooter = Boolean(createdBy || hasRpValues)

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
    <div className={`detail-panel ${hasRpValues ? "has-item-rp-footer " : ""}${className}`.trim()}>
      <DetailView item={item} />

      {hasFooter && <div className="detail-panel-footer">
        {hasRpValues && <div className="item-detail-rp-values" aria-label="RP values">
          {rpMerit > 0 && <span><small>Merit</small><strong>{rpMerit} RP</strong></span>}
          {rpCost > 0 && <span><small>Cost</small><strong>{rpCost} RP</strong></span>}
        </div>}
        {createdBy && <CreatorBadge
          createdBy={createdBy}
          creatorTag={creatorTag}
          variant="detail"
        />}
      </div>}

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
