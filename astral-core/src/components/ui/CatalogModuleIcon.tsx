import { useEffect } from "react"
import type { Module, Catalog } from "../../types/Types"
import ModuleIcon from "./ModuleIcon"
import {
  useCatalogsForModule,
  useCatalogStore,
} from "../../db/store/CatalogStore"

interface CatalogModuleIconProps {
  module: Pick<Module, "id" | "name" | "icon" | "icon_tint">
  size?: number
  alt?: string
  /** Selected constellation context, when the caller has one. */
  catalogContext?: Catalog | null
  /** Set to true only for icons rendered inside the constellation wheel. */
  allowAbyssalTint?: boolean
}

/**
 * Uses the module's regular constellation color throughout the app.
 * Abismo's color is an exception: it is only allowed in the Abismo wheel.
 */
export default function CatalogModuleIcon({
  module,
  size = 40,
  alt,
  catalogContext,
  allowAbyssalTint = false,
}: CatalogModuleIconProps) {
  const catalogsLoaded = useCatalogStore((state) => state.loaded)
  const loadCatalogs = useCatalogStore((state) => state.loadCatalogs)
  const moduleCatalogs = useCatalogsForModule(module.id)

  useEffect(() => {
    if (!catalogsLoaded) void loadCatalogs()
  }, [catalogsLoaded, loadCatalogs])

  const isAbismo = (catalog: Catalog) =>
    catalog.name.trim().toLocaleLowerCase() === "abismo"

  // Abismo is a mirror catalog, not the module's regular color source.
  const normalCatalog = moduleCatalogs.find((catalog) => !isAbismo(catalog)) ?? null
  const selectedCatalog = catalogContext ?? null
  const selectedIsAbismo = selectedCatalog !== null && isAbismo(selectedCatalog)

  // A null context means "no explicit context", not "disable module lookup".
  // This is important because non-wheel pages commonly pass catalogContext={null}.
  const displayCatalog = selectedIsAbismo
    ? allowAbyssalTint
      ? selectedCatalog
      : normalCatalog
    : selectedCatalog ?? normalCatalog

  const isAbyssalContext = selectedIsAbismo && allowAbyssalTint
  const tintColor = module.icon_tint ? displayCatalog?.color : undefined

  return (
    <span
      className="catalog-module-icon"
      data-module-id={module.id}
      data-is-abyssal={isAbyssalContext ? "true" : "false"}
      data-catalog-context={displayCatalog?.id ?? ""}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <ModuleIcon
        icon={module.icon}
        alt={alt ?? module.name}
        size={size}
        tintColor={tintColor}
      />
    </span>
  )
}
