import { useEffect } from "react"
import type { Module, Catalog } from "../../types/Types"
import ModuleIcon from "./ModuleIcon"
import {
  orderNormalCatalogs,
  useAbyssalCatalog,
  useCatalogsForModule,
  useIsModuleAbyssal,
  useCatalogStore,
  isAbyssalCatalog,
} from "../../db/store/CatalogStore"

interface CatalogModuleIconProps {
  module: Pick<Module, "id" | "name" | "icon" | "icon_tint">
  size?: number
  alt?: string
  /** Explicit display context. Pass the selected constellation here for wheel/catalog views. */
  catalogContext?: Catalog | null
}

/**
 * Renders a module icon using the color of its display constellation.
 * General lists and Skill Studio prefer a normal constellation; a view that
 * is explicitly displaying Abismo passes that catalog as catalogContext.
 */
export default function CatalogModuleIcon({
  module,
  size = 40,
  alt,
  catalogContext,
}: CatalogModuleIconProps) {
  const catalogsLoaded = useCatalogStore((state) => state.loaded)
  const loadCatalogs = useCatalogStore((state) => state.loadCatalogs)
  const normalCatalogs = useCatalogsForModule(module.id)
  const abyssalCatalog = useAbyssalCatalog()
  useEffect(() => {
    if (!catalogsLoaded) void loadCatalogs()
  }, [catalogsLoaded, loadCatalogs])
  const isAbyssalModule = useIsModuleAbyssal(module.id)

  const defaultNormalCatalog = orderNormalCatalogs(normalCatalogs)[0] ?? null
  const displayCatalog =
    catalogContext !== undefined
      ? catalogContext
      : defaultNormalCatalog ?? (isAbyssalModule ? abyssalCatalog : null)

  const tintColor =
    module.icon_tint && displayCatalog?.color ? displayCatalog.color : undefined
  const isAbyssalContext = isAbyssalCatalog(displayCatalog)

  return (
    <span
      className="catalog-module-icon"
      data-module-id={module.id}
      data-is-abyssal={isAbyssalContext ? "true" : "false"}
      data-abyssal-member={isAbyssalModule ? "true" : "false"}
      data-catalog-context={displayCatalog?.id ?? ""}
      style={{ display: "inline-flex", alignItems: "center", justifyContent: "center" }}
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
