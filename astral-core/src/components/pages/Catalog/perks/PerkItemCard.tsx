import { useEffect } from "react"
import type { ItemCardProps } from "../../../../types/Types"
import type { Perk } from "../../../../types/Types"
import ModuleIcon from "../../../ui/ModuleIcon"
import Tag from "../../../ui/Tag"
import TierDots from "../../../ui/TierDots"
import CreatorBadge from "../../../ui/CreatorBadge"
import {
  useCatalogStore,
  useAstralCoreById,
} from "../../../../db/store/CatalogStore"
import "../../../styles/ItemCard.scss"

const MAX_TAGS = 4

export default function PerkItemCard({
  item,
  selected,
  onClick,
}: ItemCardProps<Perk>) {
  const loaded = useCatalogStore((s) => s.loaded)
  const loadCatalogs = useCatalogStore((s) => s.loadCatalogs)
  const astralCore = useAstralCoreById(item.astral_core_id)

  useEffect(() => {
    if (!loaded) loadCatalogs()
  }, [loaded, loadCatalogs])

  const visibleTags = item.tags?.slice(0, MAX_TAGS) ?? []
  const extraTags = Math.max(0, (item.tags?.length ?? 0) - visibleTags.length)

  const astralLabel = item.astral_core_id
    ? astralCore?.name
    : "Origen"

  const astralIcon = astralCore?.icon

  return (
    <button
      type="button"
      className={`module-card${selected ? " is-selected" : ""}`}
      onClick={onClick}
    >
      <div className="module-card-top">
        {astralIcon && (
          <ModuleIcon icon={astralIcon} alt="" size={24} />
        )}
        <span className="module-card-name">{item.name}</span>
        <TierDots tier={item.tier} size={7} />
        {astralLabel && (
          <span className="module-card-constellation" title={astralLabel}>
            {astralLabel}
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

      <CreatorBadge
        createdBy={item.created_by}
        creatorTag={item.creator_tag}
        variant="card"
      />
    </button>
  )
}