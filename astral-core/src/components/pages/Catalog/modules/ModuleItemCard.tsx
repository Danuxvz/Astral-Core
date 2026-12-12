import { useEffect } from "react"
import type { ItemCardProps } from "../../../../types/Types"
import type { Module } from "../../../../types/Types"
import ModuleIcon from "../../../ui/ModuleIcon"
import Tag from "../../../ui/Tag"
import TierDots from "../../../ui/TierDots"
import { useCatalogStore, useCatalogsForModule } from "../../../../db/store/CatalogStore"
import "../../../styles/ItemCard.scss"

const MAX_TAGS = 4

export default function ModuleItemCard({
  item,
  selected,
  onClick,
}: ItemCardProps<Module>) {
  const loaded = useCatalogStore((s) => s.loaded)
  const loadCatalogs = useCatalogStore((s) => s.loadCatalogs)
  const catalogs = useCatalogsForModule(item.id)

  // Idempotent: the store's isLoading guard prevents duplicate fetches
  // even when N cards mount in the same tick.
  useEffect(() => {
    if (!loaded) loadCatalogs()
  }, [loaded, loadCatalogs])

  const visibleTags = item.tags?.slice(0, MAX_TAGS) ?? []
  const extraTags = Math.max(0, (item.tags?.length ?? 0) - visibleTags.length)
  const constellationLabel = catalogs.map((c) => c.name).join(", ")

  return (
    <button
      type="button"
      className={`module-card${selected ? " is-selected" : ""}`}
      onClick={onClick}
    >
      <div className="module-card-top">
        <ModuleIcon icon={item.icon} alt={item.name} size={24} />
        <span className="module-card-name">{item.name}</span>
        <TierDots tier={item.tier} size={7} />
        {constellationLabel && (
          <span className="module-card-constellation" title={constellationLabel}>
            {constellationLabel}
          </span>
        )}
      </div>

      {visibleTags.length > 0 && (
        <div className="module-card-tags">
          {visibleTags.map((slug) => (
            <Tag key={slug} slug={slug} />
          ))}
          {extraTags > 0 && (
            <span className="module-card-tags-more">+{extraTags}</span>
          )}
        </div>
      )}
    </button>
  )
}