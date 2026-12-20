import { useMemo, useState } from "react"
import type { AstralCore, Perk } from "../../../../types/Types"
import CatalogBrowserPage from "../CatalogBrowserPage"
import { useCatalogStore } from "../../../../db/store/CatalogStore"
import { fetchPerks } from "../../../../services/PerkService"
import { perksConfig } from "./perksConfig"
import "../../../styles/PerksCatalog.scss"

type PerkTab = "Perk" | "Restricción"

export default function PerksCatalog() {
  const astralCoreById = useCatalogStore((state) => state.astralCoreById)
  const [activeTab, setActiveTab] = useState<PerkTab>("Perk")

  const config = useMemo(() => ({
    ...perksConfig,
    collection: activeTab === "Perk" ? "perks" : "restrictions",
    title: activeTab === "Perk" ? "Perks" : "Restricciones",
    subtitle: activeTab === "Perk"
      ? "Explora los perks disponibles en Astral Core."
      : "Explora las restricciones disponibles en Astral Core.",
    load: async (): Promise<Perk[]> =>
      (await fetchPerks()).filter((perk) => perk.perk_type === activeTab),
    filters: perksConfig.filters.filter((filter) => filter.key !== "perk_type"),
  }), [activeTab])

  const toolbar = (
    <div className="perk-catalog-tabs" role="tablist" aria-label="Tipo de contenido">
      <button
        type="button"
        role="tab"
        aria-selected={activeTab === "Perk"}
        className={activeTab === "Perk" ? "is-active" : ""}
        onClick={() => setActiveTab("Perk")}
      >
        Perks
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={activeTab === "Restricción"}
        className={activeTab === "Restricción" ? "is-active" : ""}
        onClick={() => setActiveTab("Restricción")}
      >
        Restricciones
      </button>
    </div>
  )

  return (
    <CatalogBrowserPage<Perk, Record<string, AstralCore>>
      key={activeTab}
      config={config}
      context={astralCoreById}
      toolbar={toolbar}
    />
  )
}
