import CatalogBrowserPage from "../CatalogBrowserPage"
import { useCatalogStore } from "../../../../db/store/CatalogStore"
import { perksConfig } from "./perksConfig"

export default function PerksCatalog() {
  const astralCoreById = useCatalogStore((s) => s.astralCoreById)

  return (
    <CatalogBrowserPage
      config={perksConfig}
      context={astralCoreById}
    />
  )
}