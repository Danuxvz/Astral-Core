import { useEffect } from "react"
import type { Module, Catalog } from "../../types/Types"
import ModuleIcon from "./ModuleIcon"
import { useCatalogStore } from "../../db/store/CatalogStore"
import { resolveModuleVariant } from "../../services/moduleVariants"

interface CatalogModuleIconProps {
  module: Pick<Module, "id" | "name" | "icon" | "icon_tint"> & Partial<Module>
  size?: number
  alt?: string
  catalogContext?: Catalog | null
  allowAbyssalTint?: boolean
  colorless?: boolean
}

export default function CatalogModuleIcon({ module, size = 40, alt, catalogContext, allowAbyssalTint = false, colorless = false }: CatalogModuleIconProps) {
  const catalogsLoaded = useCatalogStore((state) => state.loaded)
  const loadCatalogs = useCatalogStore((state) => state.loadCatalogs)
  const catalogs = useCatalogStore((state) => state.catalogs)
  useEffect(() => { if (!catalogsLoaded) void loadCatalogs() }, [catalogsLoaded, loadCatalogs])

  const memberships = catalogs.filter((catalog) => (catalog.modules ?? []).includes(module.id))
  const preferred = catalogContext
    ?? (module.source_catalog_id ? catalogs.find((catalog) => catalog.id === module.source_catalog_id) : undefined)
    ?? (module.origin_catalog_id ? catalogs.find((catalog) => catalog.id === module.origin_catalog_id) : undefined)
    ?? memberships.find((catalog) => !catalog.is_central)
    ?? memberships[0]
    ?? null
  const effective = colorless
    ? (module as Module)
    : resolveModuleVariant(module as Module, preferred?.id ?? null)
  // A module with source_catalog_id has an explicit per-slot source selection.
  // Honor that selection even when it is the central/Abyssal catalogue; do not
  // accidentally strip its selected tint in skill editors and slot previews.
  const hasExplicitSelectedSource = Boolean(
    module.source_catalog_id && preferred?.id === module.source_catalog_id
  )
  const tintAllowed = !colorless && Boolean(effective.icon_tint) && Boolean(preferred?.color)
    && (!preferred?.is_central || allowAbyssalTint || catalogContext?.is_central === true || hasExplicitSelectedSource)
  const tintColor = tintAllowed ? preferred?.color ?? undefined : undefined

  return <span
    className={"catalog-module-icon" + (preferred?.is_central && tintAllowed ? " catalog-module-icon--abyssal" : "")}
    data-module-id={module.id}
    data-catalog-context={preferred?.id ?? ""}
    data-colorless={colorless ? "true" : "false"}
    style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", color: colorless ? "#ffffff" : undefined }}
  >
    <ModuleIcon icon={effective.icon} alt={alt ?? effective.name} size={size} tintColor={tintColor} />
  </span>
}
