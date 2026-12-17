import { useEffect } from "react"
import type { ItemCardProps } from "../../../../types/Types"
import type { Job } from "../../../../types/Types"
import CreatorBadge from "../../../ui/CreatorBadge"
import { useCatalogStore, useCatalogById } from "../../../../db/store/CatalogStore"
import "../../../styles/ItemCard.scss"

export default function JobItemCard({
  item,
  selected,
  onClick,
}: ItemCardProps<Job>) {
  const loaded = useCatalogStore((s) => s.loaded)
  const loadCatalogs = useCatalogStore((s) => s.loadCatalogs)
  const catalog = useCatalogById(item.catalog_id)

  useEffect(() => {
    if (!loaded) loadCatalogs()
  }, [loaded, loadCatalogs])

  const constellationLabel = item.catalog_id
    ? catalog?.name
    : "Origen"

  return (
    <button
      type="button"
      className={`module-card${selected ? " is-selected" : ""}`}
      onClick={onClick}
    >
      <div className="module-card-top">
        <span className="module-card-name">{item.name}</span>
        {constellationLabel && (
          <span className="module-card-constellation" title={constellationLabel}>
            {constellationLabel}
          </span>
        )}
      </div>

      <CreatorBadge
        createdBy={item.created_by}
        creatorTag={item.creator_tag}
        variant="card"
      />
    </button>
  )
}