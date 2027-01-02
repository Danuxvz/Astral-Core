import { useEffect } from "react"
import type { Job } from "../../../../types/Types"
import RichText from "../../../ui/RichText"
import { useCatalogStore, useCatalogById } from "../../../../db/store/CatalogStore"
import "../../../styles/DetailPanel.scss"
import "../../../styles/JobRpValues.scss"

interface JobDetailProps { item: Job }

export default function JobDetail({ item }: JobDetailProps) {
  const catalogLoaded = useCatalogStore((state) => state.loaded)
  const loadCatalogs = useCatalogStore((state) => state.loadCatalogs)
  const catalog = useCatalogById(item.catalog_id)

  useEffect(() => { if (!catalogLoaded) void loadCatalogs() }, [catalogLoaded, loadCatalogs])

  const constellationLabel = item.catalog_id ? catalog?.name : "Origen"
  const rpMerit = Number(item.rp_merit ?? 0)
  const rpCost = Number(item.rp_cost ?? 0)
  const hasRpValues = rpMerit > 0 || rpCost > 0

  return (
    <article className="module-detail">
      <header className="module-detail-header">
        <h2 className="module-detail-name">{item.name}</h2>
        {constellationLabel && <span className="module-detail-constellation">{constellationLabel}</span>}
      </header>
      {(item.description || hasRpValues) && (
        <div className="module-detail-description job-detail-description-group">
          {item.description && <RichText text={item.description} />}
          {hasRpValues && (
            <div className="job-detail-rp-values" aria-label="Reputation values">
              {rpMerit > 0 && <span className="job-detail-rp-value"><strong>RP Merit</strong><span>{rpMerit}</span></span>}
              {rpCost > 0 && <span className="job-detail-rp-value"><strong>RP Cost</strong><span>{rpCost}</span></span>}
            </div>
          )}
        </div>
      )}
      {item.effects && <div className="module-detail-description"><RichText text={item.effects} /></div>}
      {item.expert && item.expert_effect && (
        <div className="module-detail-description job-detail-expert-effect">
          <strong>Experto</strong>
          <RichText text={item.expert_effect} />
        </div>
      )}
    </article>
  )
}
