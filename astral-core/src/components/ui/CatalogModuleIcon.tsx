import { useEffect } from "react"
import type { Module, Catalog } from "../../types/Types"
import ModuleIcon from "./ModuleIcon"
import { useCatalogStore } from "../../db/store/CatalogStore"
import { resolveModuleVariant } from "../../services/moduleVariants"

function isCentralCatalog(catalog: Catalog | null | undefined): boolean {
  return Boolean(catalog && (catalog.is_central || /abyss|abiss|abismo/i.test(catalog.name)))
}

interface CatalogModuleIconProps {
  module: Pick<Module, "id" | "name" | "icon" | "icon_tint"> & Partial<Module>
  size?: number
  alt?: string
  catalogContext?: Catalog | null
  /** Selected catalog version carried by a skill-module slot relationship. */
  catalogId?: string | null
  allowAbyssalTint?: boolean
  /** Suppress constellation tint for generic module uses. */
  colorless?: boolean
  /** Render the standalone Item version with a white icon tint. */
  whiteTint?: boolean
}

export default function CatalogModuleIcon({
  module,
  size = 40,
  alt,
  catalogContext,
  catalogId,
  allowAbyssalTint = false,
  colorless = false,
  whiteTint = false,
}: CatalogModuleIconProps) {
  const catalogsLoaded = useCatalogStore((state) => state.loaded)
  const loadCatalogs = useCatalogStore((state) => state.loadCatalogs)
  const catalogs = useCatalogStore((state) => state.catalogs)
  const selectedCatalog = useCatalogStore((state) => catalogId ? state.catalogById[catalogId] ?? null : null)
  const resolvedCatalogContext = catalogContext ?? selectedCatalog
  useEffect(() => { if (!catalogsLoaded) void loadCatalogs() }, [catalogsLoaded, loadCatalogs])

  const memberships = catalogs.filter((catalog) => (catalog.modules ?? []).includes(module.id))
  const abyssalWheelContext = Boolean(allowAbyssalTint && isCentralCatalog(resolvedCatalogContext))
  const explicitContext = resolvedCatalogContext && (!isCentralCatalog(resolvedCatalogContext) || abyssalWheelContext)
    ? resolvedCatalogContext
    : null
  const sourceCatalog = module.source_catalog_id
    ? catalogs.find((catalog) => catalog.id === module.source_catalog_id)
    : undefined
  const originCatalog = module.origin_catalog_id
    ? catalogs.find((catalog) => catalog.id === module.origin_catalog_id)
    : undefined
  const preferred = explicitContext
    ?? (sourceCatalog && (!isCentralCatalog(sourceCatalog) || abyssalWheelContext) ? sourceCatalog : undefined)
    ?? (originCatalog && !isCentralCatalog(originCatalog) ? originCatalog : undefined)
    ?? memberships.find((catalog) => !isCentralCatalog(catalog))
    ?? (abyssalWheelContext ? memberships.find((catalog) => isCentralCatalog(catalog)) : undefined)
    ?? null
  const effective = colorless
    ? (module as Module)
    : resolveModuleVariant(module as Module, preferred?.id ?? null)
  const tintAllowed = !colorless && Boolean(preferred?.color)
    && (!isCentralCatalog(preferred) || abyssalWheelContext)
  const tintColor = whiteTint ? "#ffffff" : tintAllowed ? preferred?.color ?? undefined : undefined

  return <span
    className={"catalog-module-icon" + (isCentralCatalog(preferred) && tintAllowed && !whiteTint ? " catalog-module-icon--abyssal" : "")}
    data-module-id={module.id}
    data-catalog-context={whiteTint ? "item" : preferred?.id ?? ""}
    data-colorless={colorless ? "true" : "false"}
    data-item-variant={whiteTint ? "true" : "false"}
    style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", color: colorless || whiteTint ? "#ffffff" : undefined }}
  >
    <ModuleIcon icon={effective.icon} alt={alt ?? effective.name} size={size} tintColor={tintColor} />
  </span>
}
