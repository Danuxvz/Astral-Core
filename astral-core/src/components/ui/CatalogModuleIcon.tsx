import { useEffect } from "react"
import type { Module, Catalog } from "../../types/Types"
import ModuleIcon from "./ModuleIcon"
import { isAbyssalCatalog, useCatalogStore } from "../../db/store/CatalogStore"

interface CatalogModuleIconProps {
  module: Pick<Module, "id" | "name" | "icon" | "icon_tint">
  size?: number
  alt?: string
  /** The currently selected constellation in the wheel. */
  catalogContext?: Catalog | null
}

/**
 * Module icons are only tinted when a view supplies an explicit constellation
 * context. In particular, an Abismo membership must never tint the same module
 * when it is shown outside Abismo in the constellation wheel.
 */
export default function CatalogModuleIcon({
  module,
  size = 40,
  alt,
  catalogContext,
}: CatalogModuleIconProps) {
  const catalogsLoaded = useCatalogStore((state) => state.loaded)
  const loadCatalogs = useCatalogStore((state) => state.loadCatalogs)

  useEffect(() => {
    if (!catalogsLoaded) void loadCatalogs()
  }, [catalogsLoaded, loadCatalogs])

  const displayCatalog = catalogContext ?? null
  const isAbyssalContext = isAbyssalCatalog(displayCatalog)
  const tintColor =
    module.icon_tint && displayCatalog?.color
      ? displayCatalog.color
      : undefined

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
