import { useEffect } from "react"
import type { ItemCardProps, Module } from "../../../../types/Types"
import CatalogModuleIcon from "../../../ui/CatalogModuleIcon"
import ModuleTagList from "../../../ui/ModuleTagList"
import TierDots from "../../../ui/TierDots"
import CreatorBadge from "../../../ui/CreatorBadge"
import {
  useCatalogStore,
  useCatalogsForModule,
} from "../../../../db/store/CatalogStore"
import "../../../styles/ItemCard.scss"


export default function ModuleItemCard({
  item,
  selected,
  onClick,
}: ItemCardProps<Module>) {
  const loaded = useCatalogStore((state) => state.loaded)
  const loadCatalogs = useCatalogStore((state) => state.loadCatalogs)
  const catalogs = useCatalogsForModule(item.id)

  useEffect(() => {
    if (!loaded) void loadCatalogs()
  }, [loaded, loadCatalogs])

  const constellationLabel = catalogs.map((catalog) => catalog.name).join(", ")

  return (
    <button
      type="button"
      className={`module-card${selected ? " is-selected" : ""}`}
      onClick={onClick}
    >
      <div className="module-card-top">
        <CatalogModuleIcon module={item} alt={item.name} size={24} />
        <span className="module-card-name">{item.name}</span>
        <TierDots tier={item.tier} size={7} />
        {constellationLabel && (
          <span className="module-card-constellation" title={constellationLabel}>
            {constellationLabel}
          </span>
        )}
      </div>

      <ModuleTagList module={item} className="module-card-tags" />

      <CreatorBadge
        createdBy={item.created_by}
        creatorTag={item.creator_tag}
        variant="card"
      />
    </button>
  )
}
