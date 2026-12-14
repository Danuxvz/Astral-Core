import CatalogBrowserPage from "../CatalogBrowserPage"
import { useCatalogStore } from "../../../../db/store/CatalogStore"
import { jobsConfig } from "./jobsConfig"

export default function JobsCatalog() {
  const catalogById = useCatalogStore((s) => s.catalogById)

  return (
    <CatalogBrowserPage
      config={jobsConfig}
      context={catalogById}
    />
  )
}