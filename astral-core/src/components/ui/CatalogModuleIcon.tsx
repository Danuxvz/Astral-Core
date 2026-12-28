import { useEffect } from "react"
import type { Module, Catalog } from "../../types/Types"
import ModuleIcon from "./ModuleIcon"
import { useCatalogStore, useCatalogsForModule } from "../../db/store/CatalogStore"

interface CatalogModuleIconProps {
  module: Pick<Module, "id" | "name" | "icon" | "icon_tint"> & Partial<Pick<Module, "catalog_id" | "variant_type">>
  size?: number
  alt?: string
  catalogContext?: Catalog | null
  allowAbyssalTint?: boolean
  /** Generic item modules are intentionally not affiliated with a constellation. */
  colorless?: boolean
}

export default function CatalogModuleIcon({
  module,
  size = 40,
  alt,
  catalogContext,
  allowAbyssalTint = true,
  colorless = false,
}: CatalogModuleIconProps) {
  const catalogsLoaded = useCatalogStore((state) => state.loaded)
  const loadCatalogs = useCatalogStore((state) => state.loadCatalogs)
  const catalogById = useCatalogStore((state) => state.catalogById)
  const moduleCatalogs = useCatalogsForModule(module.id)

  useEffect(() => {
    if (!catalogsLoaded) void loadCatalogs()
  }, [catalogsLoaded, loadCatalogs])

  const recordCatalog = module.catalog_id ? catalogById[module.catalog_id] ?? null : null
  const fallbackCatalog = moduleCatalogs.find((catalog) => !catalog.is_central) ?? null
  // A No Catalog variant is explicitly neutral even when rendered inside a
  // catalog-scoped surface. It must not inherit that surface's color.
  const displayCatalog = module.variant_type === "none"
    ? null
    : recordCatalog ?? catalogContext ?? fallbackCatalog
  const isAbyssal = displayCatalog?.is_central === true
  const tintColor = colorless
    ? undefined
    : module.icon_tint && displayCatalog && (!isAbyssal || allowAbyssalTint)
      ? displayCatalog.color ?? undefined
      : undefined

  return (
    <span
      className={"catalog-module-icon" + (isAbyssal && !colorless ? " catalog-module-icon--abyssal" : "")}
      data-module-id={module.id}
      data-catalog-context={displayCatalog?.id ?? ""}
      data-colorless={colorless ? "true" : "false"}
      style={{ display: "inline-flex", alignItems: "center", justifyContent: "center" }}
    >
      <ModuleIcon icon={module.icon} alt={alt ?? module.name} size={size} tintColor={tintColor} />
    </span>
  )
}
