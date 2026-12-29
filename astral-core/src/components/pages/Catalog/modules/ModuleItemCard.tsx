import { useEffect } from "react"
import type { ItemCardProps, Module } from "../../../../types/Types"
import CatalogModuleIcon from "../../../ui/CatalogModuleIcon"
import ModuleTagList from "../../../ui/ModuleTagList"
import TierDots from "../../../ui/TierDots"
import CreatorBadge from "../../../ui/CreatorBadge"
import { useCatalogStore } from "../../../../db/store/CatalogStore"
import { resolveModuleVariant } from "../../../../services/moduleVariants"
import "../../../styles/ItemCard.scss"

function isCentralCatalog(catalog: { is_central?: boolean; name: string }): boolean {
  return Boolean(catalog.is_central || /abyss|abiss|abismo/i.test(catalog.name))
}

export default function ModuleItemCard({ item, selected, onClick }: ItemCardProps<Module>) {
  const loaded = useCatalogStore((state) => state.loaded)
  const loadCatalogs = useCatalogStore((state) => state.loadCatalogs)
  const catalogs = useCatalogStore((state) => state.catalogs)
  useEffect(() => { if (!loaded) void loadCatalogs() }, [loaded, loadCatalogs])
  const memberships = catalogs.filter((catalog) => (catalog.modules ?? []).includes(item.id))
  const origin = memberships.find((catalog) => catalog.id === item.origin_catalog_id && !isCentralCatalog(catalog))
    ?? memberships.find((catalog) => !isCentralCatalog(catalog))
    ?? null
  const displayed = resolveModuleVariant(item, origin?.id ?? null)
  // The central/Abismo constellation mirrors every module, so it should not appear as a visible association.
  // Keep it in memberships above because origin selection and tint resolution still need the full list.
  const label = memberships.filter((catalog) => !isCentralCatalog(catalog)).map((catalog) => catalog.name).join(", ")

  return <button type="button" className={`module-card${selected ? " is-selected" : ""}`} onClick={onClick}>
    <div className="module-card-top">
      <CatalogModuleIcon module={displayed} alt={displayed.name} size={24} catalogContext={origin} />
      <span className="module-card-name">{displayed.name}</span>
      <TierDots tier={displayed.tier} size={7} />
      {label && <span className="module-card-constellation" title={label}>{label}</span>}
    </div>
    <ModuleTagList module={displayed} className="module-card-tags" />
    <CreatorBadge createdBy={item.created_by} creatorTag={item.creator_tag} variant="card" />
  </button>
}
