import { useEffect } from "react"
import type { Module, Catalog } from "../../types/Types"
import ModuleIcon from "./ModuleIcon"
import { useCatalogsForModule, useCatalogStore } from "../../db/store/CatalogStore"

interface CatalogModuleIconProps {
  module: Pick<Module, "id" | "name" | "icon" | "icon_tint">
  size?: number
  alt?: string
  catalogContext?: Catalog | null
  allowAbyssalTint?: boolean
  /** Render generic/item modules white instead of inheriting a constellation tint. */
  colorless?: boolean
}

export default function CatalogModuleIcon({ module, size = 40, alt, catalogContext, allowAbyssalTint = false, colorless = false }: CatalogModuleIconProps) {
  const catalogsLoaded = useCatalogStore((state) => state.loaded)
  const loadCatalogs = useCatalogStore((state) => state.loadCatalogs)
  const moduleCatalogs = useCatalogsForModule(module.id)
  useEffect(() => { if (!catalogsLoaded) void loadCatalogs() }, [catalogsLoaded, loadCatalogs])

  const normalCatalog = moduleCatalogs.find((catalog) => !catalog.is_central) ?? null
  const selectedCatalog = catalogContext ?? null
  const selectedIsAbyssal = selectedCatalog?.is_central === true
  const isAbyssalContext = selectedIsAbyssal && allowAbyssalTint
  const displayCatalog = isAbyssalContext ? selectedCatalog : selectedCatalog && !selectedIsAbyssal ? selectedCatalog : normalCatalog
  const tintColor = colorless ? "#ffffff" : module.icon_tint ? displayCatalog?.color : undefined

  return <span
    className={"catalog-module-icon" + (isAbyssalContext ? " catalog-module-icon--abyssal" : "")}
    data-module-id={module.id}
    data-is-abyssal={isAbyssalContext ? "true" : "false"}
    data-catalog-context={displayCatalog?.id ?? ""}
    data-colorless={colorless ? "true" : "false"}
    style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", color: colorless ? "#ffffff" : undefined }}
  >
    <ModuleIcon icon={module.icon} alt={alt ?? module.name} size={size} tintColor={tintColor ?? undefined} />
  </span>
}
