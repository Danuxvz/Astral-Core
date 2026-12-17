import { useEffect } from "react"
import type { ItemCardProps } from "../../../../types/Types"
import type { Module } from "../../../../types/Types"
import ModuleIcon from "../../../ui/ModuleIcon"
import Tag from "../../../ui/Tag"
import TierDots from "../../../ui/TierDots"
import CreatorBadge from "../../../ui/CreatorBadge"
import {
  useCatalogStore,
  useCatalogsForModule,
} from "../../../../db/store/CatalogStore"
import "../../../styles/ItemCard.scss"

const MAX_TAGS = 4

/**
 * Infer the visual category for a tag slug based on its role in the
 * module. Used for custom values that aren't in the tags table — e.g. a
 * designer typing "melee" as a range_type or "charged" as a timing.
 * Without this, unknown slugs fall back to the default blue preset.
 */
function inferModuleTagCategory(
  module: Module,
  slug: string
): string | undefined {
  if (module.module_type === "range" && module.range_type === slug) {
    return "range"
  }
  if (module.module_type === "effect" && module.element === slug) {
    return "effect"
  }
  if (module.module_type === "special") {
    if (slug === "special_category") return "special"
    if (module.timing === slug) return "special"
  }
  return undefined
}

export default function ModuleItemCard({
  item,
  selected,
  onClick,
}: ItemCardProps<Module>) {
  const loaded = useCatalogStore((s) => s.loaded)
  const loadCatalogs = useCatalogStore((s) => s.loadCatalogs)
  const catalogs = useCatalogsForModule(item.id)

  useEffect(() => {
    if (!loaded) loadCatalogs()
  }, [loaded, loadCatalogs])

  const visibleTags = item.tags?.slice(0, MAX_TAGS) ?? []
  const extraTags = Math.max(0, (item.tags?.length ?? 0) - visibleTags.length)
  const constellationLabel = catalogs.map((c) => c.name).join(", ")

  const tintColor =
    item.icon_tint && catalogs[0]?.color ? catalogs[0].color : undefined

  return (
    <button
      type="button"
      className={`module-card${selected ? " is-selected" : ""}`}
      onClick={onClick}
    >
      <div className="module-card-top">
        <ModuleIcon
          icon={item.icon}
          alt={item.name}
          size={24}
          tintColor={tintColor}
        />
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
            <Tag
              key={slug}
              slug={slug}
              category={inferModuleTagCategory(item, slug)}
            />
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