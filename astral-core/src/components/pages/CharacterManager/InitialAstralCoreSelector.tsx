import { useEffect, useMemo, useState } from "react"
import { useCatalogStore } from "../../../db/store/CatalogStore"
import { useModuleStore } from "../../../db/store/ModuleStore"
import type { AstralCore, Catalog, Module, Perk } from "../../../types/Types"
import { fetchModulesByIds } from "../../../services/ModuleService"
import { fetchPerksByIds } from "../../../services/PerkService"
import ModuleIcon from "../../ui/ModuleIcon"
import CatalogModuleIcon from "../../ui/CatalogModuleIcon"
import RichText from "../../ui/RichText"
import ContentDetailModal from "../../ui/ContentDetailModal"
import ModuleDetail from "../Catalog/modules/ModuleDetail"
import ConstellationWheel from "../Catalog/constellations/ConstellationWheel"
import "../../styles/ContentDetailModal.scss"

interface InitialAstralCoreSelectorProps {
  value: string | null
  onChange: (coreId: string | null) => void
}

export default function InitialAstralCoreSelector({
  value,
  onChange,
}: InitialAstralCoreSelectorProps) {
  const catalogs = useCatalogStore((state) => state.catalogs)
  const coresByCatalog = useCatalogStore((state) => state.coresByCatalog)
  const coreById = useCatalogStore((state) => state.astralCoreById)
  const catalogLoaded = useCatalogStore((state) => state.loaded)
  const catalogLoading = useCatalogStore((state) => state.isLoading)
  const catalogError = useCatalogStore((state) => state.error)
  const loadCatalogs = useCatalogStore((state) => state.loadCatalogs)

  const modulesLoaded = useModuleStore((state) => state.loaded)
  const modulesLoading = useModuleStore((state) => state.isLoading)
  const modulesError = useModuleStore((state) => state.error)
  const loadModules = useModuleStore((state) => state.load)

  const selectedCore = value ? coreById[value] ?? null : null

  const [selectedCatalogId, setSelectedCatalogId] = useState<string | null>(
    selectedCore?.catalog_id ?? null
  )

  const [resolvedRewardModules, setResolvedRewardModules] = useState<Module[]>([])
  const [unlockPerk, setUnlockPerk] = useState<Perk | null>(null)
  const [rewardsLoading, setRewardsLoading] = useState(false)

  // Module detail selection for the existing reusable detail modal.
  const [selectedRewardModule, setSelectedRewardModule] = useState<Module | null>(null)

  useEffect(() => {
    if (!catalogLoaded && !catalogLoading) {
      void loadCatalogs()
    }

    if (!modulesLoaded && !modulesLoading) {
      void loadModules()
    }
  }, [
    catalogLoaded,
    catalogLoading,
    loadCatalogs,
    modulesLoaded,
    modulesLoading,
    loadModules,
  ])

  useEffect(() => {
    if (selectedCore?.catalog_id) {
      setSelectedCatalogId(selectedCore.catalog_id)
    }
  }, [selectedCore?.catalog_id])

  // A module detail from another core should never remain open after the
  // selected Astral Core changes.
  useEffect(() => {
    setSelectedRewardModule(null)
  }, [value])

  const selectedCatalog: Catalog | undefined = catalogs.find(
    (catalog) => catalog.id === selectedCatalogId
  )

  const cores = selectedCatalogId
    ? coresByCatalog[selectedCatalogId] ?? []
    : []

  const creationModuleIds = useMemo(
    () => [...new Set(selectedCore?.unlock_rewards_config?.creation_module_ids ?? [])],
    [selectedCore]
  )

  const unlockModuleIds = useMemo(
    () => [...new Set(selectedCore?.unlock_rewards_config?.unlock_module_ids ?? [])],
    [selectedCore]
  )

  const unlockPerkId =
    selectedCore?.unlock_rewards_config?.unlock_perk_id ?? null

  const moduleLookupKey = [...creationModuleIds, ...unlockModuleIds]
    .sort()
    .join("|")

  useEffect(() => {
    let cancelled = false

    const moduleIds = moduleLookupKey
      ? moduleLookupKey.split("|")
      : []

    setResolvedRewardModules([])
    setUnlockPerk(null)

    if (moduleIds.length === 0 && !unlockPerkId) {
      setRewardsLoading(false)
      return
    }

    setRewardsLoading(true)

    void Promise.all([
      fetchModulesByIds(moduleIds),
      unlockPerkId
        ? fetchPerksByIds([unlockPerkId])
        : Promise.resolve([]),
    ])
      .then(([moduleRows, perkRows]) => {
        if (cancelled) return

        setResolvedRewardModules(moduleRows)

        setUnlockPerk(
          unlockPerkId
            ? perkRows.find((perk) => perk.id === unlockPerkId) ?? null
            : null
        )
      })
      .catch((error) => {
        console.error("Failed to resolve starting Astral Core rewards", error)
      })
      .finally(() => {
        if (!cancelled) {
          setRewardsLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [moduleLookupKey, unlockPerkId])

  // Use the targeted lookup as the source of truth. Falling back to the broad
  // module store here could display a stale module whose UUID was deleted remotely.
  const allModulesById = useMemo(
    () =>
      Object.fromEntries(
        resolvedRewardModules.map((module) => [module.id, module])
      ) as Record<string, Module>,
    [resolvedRewardModules]
  )

  const creationModules = creationModuleIds
    .map((id) => allModulesById[id])
    .filter((module): module is Module => Boolean(module))

  const unlockModules = unlockModuleIds
    .map((id) => allModulesById[id])
    .filter((module): module is Module => Boolean(module))

  const chooseCatalog = (catalog: Catalog) => {
    setSelectedCatalogId(catalog.id)

    if (selectedCore?.catalog_id !== catalog.id) {
      onChange(null)
    }
  }

  // Reuse the normal Catalog Module Detail presentation and lock it to the
  // constellation associated with the selected starting Astral Core.
  const RewardModuleDetail = ({ item }: { item: Module }) => (
    <ModuleDetail
      item={item}
      catalogContext={selectedCatalog ?? null}
      fixedCatalogContext
    />
  )

  return (
    <section
      className="initial-core-selector"
      aria-label="Choose an initial Astral Core"
    >
      <header className="initial-core-selector-heading">
        <div>
          <h3>Astral Core inicial</h3>
        </div>
      </header>

      {catalogLoading || modulesLoading ? (
        <div className="initial-core-loading">
          Loading constellations and Astral Cores…
        </div>
      ) : catalogError || modulesError ? (
        <div className="initial-core-error" role="alert">
          {catalogError || modulesError}
        </div>
      ) : catalogs.length === 0 ? (
        <div className="initial-core-loading">
          No constellations are available yet.
        </div>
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

                {selectedCatalog.description && (
                  <div className="initial-core-constellation-description">
                    <RichText text={selectedCatalog.description} />
                  </div>
                )}

                {cores.length === 0 ? (
                  <p className="initial-core-empty">
                    This constellation has no Astral Cores available.
                  </p>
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
                        <span className="initial-core-option-icon">
                          {core.icon ? (
                            <ModuleIcon
                              icon={core.icon}
                              alt=""
                              size={24}
                            />
                          ) : (
                            "◆"
                          )}
                        </span>

                        <span className="initial-core-option-copy">
                          <strong>{core.name}</strong>

                          {core.description && (
                            <span>
                              <RichText text={core.description} />
                            </span>
                          )}
                        </span>

                        {value === core.id && (
                          <span className="initial-core-option-check">
                            Selected
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="initial-core-empty">
                Select a constellation on the wheel to view its Astral Cores.
              </div>
            )}

            {selectedCore && (
              <div className="initial-core-reward-preview">
                <h4>Starting rewards</h4>

                {rewardsLoading && (
                  <p>Loading reward details…</p>
                )}

                <div className="initial-core-reward-subsection">
                  <strong>Al crear el personaje</strong>

                  {creationModules.length > 0 ? (
                    <div className="initial-core-reward-list">
                      {creationModules.map((module) => (
                        <button
                          type="button"
                          key={module.id}
                          className="initial-core-reward-item initial-core-reward-module"
                          title={`View ${module.name} details`}
                          aria-label={`View details for ${module.name}`}
                          onClick={() => setSelectedRewardModule(module)}
                        >
                          <CatalogModuleIcon
                            module={module}
                            alt=""
                            size={28}
                            catalogContext={selectedCatalog}
                            allowAbyssalTint={false}
                            colorless={selectedCatalog?.is_central === true}
                          />

                        </button>
                      ))}
                    </div>
                  ) : (
                    <p>No creation modules are assigned.</p>
                  )}

                  {creationModules.length < creationModuleIds.length &&
                    !rewardsLoading && (
                      <p className="initial-core-error">
                        One or more configured creation rewards no longer exist
                        and will be skipped. Update this core’s rewards in Studio.
                      </p>
                    )}
                </div>

                <div className="initial-core-reward-subsection">
                  <strong>Recompensas al desbloquear</strong>

                  {unlockModules.length > 0 && (
                    <div className="initial-core-reward-list">
                      {unlockModules.map((module) => (
                        <button
                          type="button"
                          key={module.id}
                          className="initial-core-reward-item initial-core-reward-module"
                          title={`View ${module.name} details`}
                          aria-label={`View details for ${module.name}`}
                          onClick={() => setSelectedRewardModule(module)}
                        >
                          <CatalogModuleIcon
                            module={module}
                            alt=""
                            size={28}
                            catalogContext={selectedCatalog}
                            allowAbyssalTint={false}
                            colorless={selectedCatalog?.is_central === true}
                          />

                        </button>
                      ))}
                    </div>
                  )}

                  {unlockPerk && (
                    <div className="initial-core-reward-item initial-core-reward-perk">
                      <span className="initial-core-option-icon">
                        {unlockPerk.icon ? (
                          <ModuleIcon
                            icon={unlockPerk.icon}
                            alt=""
                            size={22}
                          />
                        ) : (
                          "✦"
                        )}
                      </span>

                      <span>{unlockPerk.name}</span>
                      <small>Perk · free</small>
                    </div>
                  )}

                  {!unlockModuleIds.length &&
                    !unlockPerkId &&
                    !rewardsLoading && (
                      <p>No unlock rewards are assigned.</p>
                    )}

                  {unlockModules.length < unlockModuleIds.length &&
                    !rewardsLoading && (
                      <p className="initial-core-error">
                        One or more configured unlock rewards no longer exist
                        and will be skipped. Update this core’s rewards in Studio.
                      </p>
                    )}

                  {!unlockPerk && unlockPerkId && !rewardsLoading && (
                    <p className="initial-core-error">
                      The configured unlock perk could not be loaded.
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {selectedRewardModule && (
        <ContentDetailModal
          item={selectedRewardModule}
          DetailView={RewardModuleDetail}
          onClose={() => setSelectedRewardModule(null)}
        />
      )}
    </section>
  )
}