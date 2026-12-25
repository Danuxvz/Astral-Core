import { useEffect, useMemo, useState } from "react"
import { useCatalogStore } from "../../../db/store/CatalogStore"
import { useModuleStore } from "../../../db/store/ModuleStore"
import type { AstralCore, Catalog } from "../../../types/Types"
import ModuleIcon from "../../ui/ModuleIcon"
import CatalogModuleIcon from "../../ui/CatalogModuleIcon"
import RichText from "../../ui/RichText"
import ConstellationWheel from "../Catalog/constellations/ConstellationWheel"

interface InitialAstralCoreSelectorProps {
  value: string | null
  onChange: (coreId: string | null) => void
}

export default function InitialAstralCoreSelector({ value, onChange }: InitialAstralCoreSelectorProps) {
  const catalogs = useCatalogStore((state) => state.catalogs)
  const coresByCatalog = useCatalogStore((state) => state.coresByCatalog)
  const coreById = useCatalogStore((state) => state.astralCoreById)
  const catalogLoaded = useCatalogStore((state) => state.loaded)
  const catalogLoading = useCatalogStore((state) => state.isLoading)
  const catalogError = useCatalogStore((state) => state.error)
  const loadCatalogs = useCatalogStore((state) => state.loadCatalogs)

  const modulesById = useModuleStore((state) => state.byId)
  const modulesLoaded = useModuleStore((state) => state.loaded)
  const modulesLoading = useModuleStore((state) => state.isLoading)
  const modulesError = useModuleStore((state) => state.error)
  const loadModules = useModuleStore((state) => state.load)

  const selectedCore = value ? coreById[value] ?? null : null
  const [selectedCatalogId, setSelectedCatalogId] = useState<string | null>(selectedCore?.catalog_id ?? null)

  useEffect(() => {
    if (!catalogLoaded && !catalogLoading) void loadCatalogs()
    if (!modulesLoaded && !modulesLoading) void loadModules()
  }, [catalogLoaded, catalogLoading, loadCatalogs, modulesLoaded, modulesLoading, loadModules])

  useEffect(() => {
    if (selectedCore?.catalog_id) setSelectedCatalogId(selectedCore.catalog_id)
  }, [selectedCore?.catalog_id])

  const selectedCatalog: Catalog | undefined = catalogs.find((catalog) => catalog.id === selectedCatalogId)
  const cores = selectedCatalogId ? coresByCatalog[selectedCatalogId] ?? [] : []
  const creationModules = useMemo(() => {
    const ids = selectedCore?.unlock_rewards_config?.creation_module_ids ?? []
    return ids.map((id) => modulesById[id]).filter((module) => Boolean(module))
  }, [selectedCore, modulesById])

  const chooseCatalog = (catalog: Catalog) => {
    setSelectedCatalogId(catalog.id)
    if (selectedCore?.catalog_id !== catalog.id) onChange(null)
  }

  return (
    <section className="initial-core-selector" aria-label="Choose an initial Astral Core">
      <header className="initial-core-selector-heading">
        <div>
          <span className="character-section-eyebrow">Starting alignment</span>
          <h3>Choose your initial Astral Core</h3>
          <p>Your starting core determines your constellation alignment and grants its creation modules.</p>
        </div>
        {selectedCatalog && <span className="initial-core-alignment">Alignment {selectedCatalog.alignment_position ?? "—"}</span>}
      </header>

      {catalogLoading || modulesLoading ? (
        <div className="initial-core-loading">Loading constellations and Astral Cores…</div>
      ) : catalogError || modulesError ? (
        <div className="initial-core-error" role="alert">{catalogError || modulesError}</div>
      ) : catalogs.length === 0 ? (
        <div className="initial-core-loading">No constellations are available yet.</div>
      ) : (
        <div className="initial-core-selector-layout">
          <div className="initial-core-wheel-panel">
            <ConstellationWheel
              catalogs={catalogs}
              coresByCatalog={coresByCatalog}
              onSelect={chooseCatalog}
              selectedCatalogId={selectedCatalogId}
            />
          </div>

          <div className="initial-core-choice-panel">
            {selectedCatalog ? (
              <>
                <h4>{selectedCatalog.name}</h4>
                {selectedCatalog.description && <div className="initial-core-constellation-description"><RichText text={selectedCatalog.description} /></div>}
                {cores.length === 0 ? (
                  <p className="initial-core-empty">This constellation has no Astral Cores available.</p>
                ) : (
                  <div className="initial-core-options">
                    {cores.map((core: AstralCore) => (
                      <button
                        type="button"
                        key={core.id}
                        className={`initial-core-option${value === core.id ? " is-selected" : ""}`}
                        aria-pressed={value === core.id}
                        onClick={() => onChange(core.id)}
                      >
                        <span className="initial-core-option-icon">{core.icon ? <ModuleIcon icon={core.icon} alt="" size={24} /> : "◆"}</span>
                        <span className="initial-core-option-copy">
                          <strong>{core.name}</strong>
                          {core.description && <span><RichText text={core.description} /></span>}
                        </span>
                        {value === core.id && <span className="initial-core-option-check">Selected</span>}
                      </button>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="initial-core-empty">Select a constellation on the wheel to view its Astral Cores.</div>
            )}

            {selectedCore && (
              <div className="initial-core-reward-preview">
                <h4>Starting modules</h4>
                {creationModules.length > 0 ? (
                  <div className="initial-core-reward-list">
                    {creationModules.map((module) => (
                      <div key={module.id} className="initial-core-reward-item">
                        <CatalogModuleIcon
                          module={module}
                          alt=""
                          size={22}
                          catalogContext={selectedCatalog}
                          allowAbyssalTint={false}
                          colorless={selectedCatalog?.is_central === true}
                        />
                        <span>{module.name}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p>No creation modules are assigned to this core.</p>
                )}
              </div>
            )}
          </div>
        </div>
      )}
      {!value && <p className="initial-core-required">An initial Astral Core is required to create the character.</p>}
    </section>
  )
}
