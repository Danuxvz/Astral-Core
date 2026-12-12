import CatalogBrowserPage from "../CatalogBrowserPage"
import { useCatalogStore } from "../../../../db/store/CatalogStore"
import { modulesConfig } from "./modulesConfig"

export default function ModulesCatalog() {
  const moduleToCatalogs = useCatalogStore((s) => s.moduleToCatalogs)

  return (
    <CatalogBrowserPage
      config={modulesConfig}
      context={moduleToCatalogs}
    />
  )
}