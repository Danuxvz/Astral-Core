import { useEffect } from "react"
import type { ItemCardProps } from "../../../../types/Types"
import type { Job } from "../../../../types/Types"
import CreatorBadge from "../../../ui/CreatorBadge"
import {
  useCatalogStore,
  useCatalogById,
} from "../../../../db/store/CatalogStore"
import "../../../styles/ItemCard.scss"
import "../../../styles/JobRpValues.scss"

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

  const constellationLabel = item.catalog_id ? catalog?.name : "Origen"
  const rpMerit = Number(item.rp_merit ?? 0)
  const rpCost = Number(item.rp_cost ?? 0)

  return (
    <button
      type="button"
      className={
        "module-card" +
        (selected ? " is-selected" : "") +
        (item.isDraft ? " skill-card--draft" : "")
      }
      onClick={onClick}
    >
      <div className="module-card-top">
        <span className="module-card-name">
          {item.name || "(sin nombre)"}
        </span>
        {item.isDraft && (
          <span className="skill-card-draft-badge">draft</span>
        )}
        {constellationLabel && (
          <span className="module-card-constellation" title={constellationLabel}>
            {constellationLabel}
          </span>
        )}
      </div>

      {(rpMerit > 0 || rpCost > 0) && (
        <div className="job-card-rp-values">
          {rpMerit > 0 && <span>Merit {rpMerit} RP</span>}
          {rpCost > 0 && <span>Cost {rpCost} RP</span>}
        </div>
      )}

      {!item.isDraft && (
        <CreatorBadge
          createdBy={item.created_by}
          creatorTag={item.creator_tag}
          variant="card"
        />
      )}
    </button>
  )
}
