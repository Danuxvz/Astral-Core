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
  /** True only while rendering modules inside the central Abyssal catalog. */
  allowAbyssalTint?: boolean
}

/**
 * Uses the selected constellation color when a catalog context is supplied,
 * otherwise the module's regular constellation color. The central catalog's
 * color is only used in its own view when allowAbyssalTint is enabled.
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

  const normalCatalog = moduleCatalogs[0] ?? null
  const selectedCatalog = catalogContext ?? null
  // The is_central flag is the sole source of truth. Catalog names are editable.
  const selectedIsAbyssal = selectedCatalog?.is_central === true

  // In the central catalog view, its color takes priority over every regular
  // catalog the module may also belong to. Outside that view, use the selected
  // regular context or the module's ordinary catalog membership.
  const isAbyssalContext = selectedIsAbyssal && allowAbyssalTint
  const displayCatalog = isAbyssalContext
    ? selectedCatalog
    : selectedCatalog && !selectedIsAbyssal
      ? selectedCatalog
      : normalCatalog

  const tintColor = module.icon_tint ? displayCatalog?.color : undefined

  return (
    <span
      className={
        "catalog-module-icon" +
        (isAbyssalContext ? " catalog-module-icon--abyssal" : "")
      }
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
