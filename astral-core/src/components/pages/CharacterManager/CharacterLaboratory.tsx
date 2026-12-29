import { useCallback, useEffect, useMemo, useState } from "react"
import { runSync } from "../../../db/sync/SyncManager"
import { useCatalogStore } from "../../../db/store/CatalogStore"
import { useModuleStore } from "../../../db/store/ModuleStore"
import { usePerkStore } from "../../../db/store/PerkStore"
import { useCharacterStore } from "../../../manager/CharacterStore"
import { assignInitialAstralCoreToCharacter, ensureCharacterInitialAstralCoreRewards } from "../../../manager/initialAstralCore"
import { ensureCharacterStatTreeRootRewards, purchaseCharacterStatTreeNode } from "../../../services/CharacterStatTreeService"
import { fetchPerksByIds } from "../../../services/PerkService"
import {
  calculateCatalogItemPrice,
  type CatalogPricingModifier,
} from "../../../services/catalogPricing"
import {
  calculateCatalogLevelsUsed,
  cancelCharacterModulePurchase,
  fetchCharacterConstellationProgress,
  fetchCharacterLaboratorySnapshot,
  purchaseCharacterCoreClass,
  purchaseCharacterModule,
  purchaseCharacterPerk,
} from "../../../services/CharacterLaboratoryService"
import type { AstralCore, CharacterConstellationProgress, CharacterModule, Catalog, Module, Perk, StatTreeNode, PrimaryStatTreeStat } from "../../../types/Types"
import ConstellationWheel from "../Catalog/constellations/ConstellationWheel"
import InitialAstralCoreSelector from "./InitialAstralCoreSelector"
import LaboratoryConstellationView from "./LaboratoryConstellationView"
import "../../styles/CharacterLaboratory.scss"
import "../../styles/ConstellationsCatalog.scss"
import "../../styles/CharacterLabProgression.scss"

const NO_PRICING_MODIFIERS: CatalogPricingModifier[] = []

function moduleKey(catalogId: string, moduleId: string) {
  return `${catalogId}::${moduleId}`
}

function moduleCatalogId(entry: CharacterModule) {
  return entry.catalog_id ?? (entry.source === "catalog" ? entry.source_id ?? null : null)
}

function isPurchasedModule(entry: CharacterModule | undefined) {
  return Boolean(entry && (entry.is_purchase === true || Number(entry.purchase_cost ?? 0) > 0))
}

export default function CharacterLaboratory() {
  const data = useCharacterStore((state) => state.data)
  const loadCharacter = useCharacterStore((state) => state.loadCharacter)

  const catalogs = useCatalogStore((state) => state.catalogs)
  const coresByCatalog = useCatalogStore((state) => state.coresByCatalog)
  const astralCores = useCatalogStore((state) => state.astralCores)
  const catalogLoaded = useCatalogStore((state) => state.loaded)
  const catalogLoading = useCatalogStore((state) => state.isLoading)
  const catalogError = useCatalogStore((state) => state.error)
  const loadCatalogs = useCatalogStore((state) => state.loadCatalogs)

  const modulesById = useModuleStore((state) => state.byId)
  const modulesLoaded = useModuleStore((state) => state.loaded)
  const modulesLoading = useModuleStore((state) => state.isLoading)
  const modulesError = useModuleStore((state) => state.error)
  const loadModules = useModuleStore((state) => state.load)

  const perks = usePerkStore((state) => state.perks)
  const perksLoaded = usePerkStore((state) => state.loaded)
  const loadPerks = usePerkStore((state) => state.load)

  const [selectedCatalogId, setSelectedCatalogId] = useState<string | null>(null)
  const [progress, setProgress] = useState<CharacterConstellationProgress[]>([])
  const [unlockedCoreIds, setUnlockedCoreIds] = useState<string[]>([])
  const [busyModuleId, setBusyModuleId] = useState<string | null>(null)
  const [busyCoreId, setBusyCoreId] = useState<string | null>(null)
  const [busyPerkId, setBusyPerkId] = useState<string | null>(null)
  const [busyStatNodeId, setBusyStatNodeId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (!catalogLoaded && !catalogLoading) void loadCatalogs()
    if (!modulesLoaded && !modulesLoading) void loadModules()
    if (!perksLoaded) void loadPerks()
  }, [catalogLoaded, catalogLoading, loadCatalogs, modulesLoaded, modulesLoading, loadModules, perksLoaded, loadPerks])

  const character = data?.character
  const characterId = character?.id

  const refreshProgress = useCallback(async () => {
    if (!characterId) return
    setProgress(await fetchCharacterConstellationProgress(characterId))
  }, [characterId])

  /**
   * Refresh only the Laboratory-owned rows in Zustand. Calling loadCharacter
   * here toggles the whole Character Manager into its loading screen, which
   * unmounts the Lab and loses the selected constellation.
   */
  const refreshCharacterLaboratoryData = useCallback(async (targetCharacterId: string) => {
    const snapshot = await fetchCharacterLaboratorySnapshot(targetCharacterId)
    const current = useCharacterStore.getState().data
    if (current?.character.id === targetCharacterId) {
      useCharacterStore.setState({
        data: {
          ...current,
          secondaryStats: snapshot.secondaryStats ?? current.secondaryStats,
          modules: snapshot.modules,
          perks: snapshot.perks,
          statModifiers: snapshot.statModifiers,
        },
      })
    }
    setUnlockedCoreIds(snapshot.unlockedCores.map((entry) => entry.astral_core_id))
  }, [])

  useEffect(() => {
    if (!characterId || !catalogLoaded) return

    let cancelled = false
    setSelectedCatalogId(null)
    setError(null)
    setNotice(null)
    void (async () => {
      try {
        const startingRewards = await ensureCharacterInitialAstralCoreRewards(characterId)
        if (startingRewards.modulesAdded > 0 || startingRewards.perksAdded > 0) {
          await loadCharacter(characterId)
        }
        await ensureCharacterStatTreeRootRewards(characterId)
        if (character?.user_id) {
          void runSync(character.user_id).catch((syncError) => console.warn("Character progression rewards will sync later", syncError))
        }
        const [rows, snapshot] = await Promise.all([
          fetchCharacterConstellationProgress(characterId),
          fetchCharacterLaboratorySnapshot(characterId),
        ])
        if (cancelled) return
        setProgress(rows)
        setUnlockedCoreIds(snapshot.unlockedCores.map((entry) => entry.astral_core_id))
        const current = useCharacterStore.getState().data
        if (current?.character.id === characterId) {
          useCharacterStore.setState({
            data: {
              ...current,
              modules: snapshot.modules,
              perks: snapshot.perks,
              statModifiers: snapshot.statModifiers,
            },
          })
        }
      } catch (loadError) {
        console.error("Failed to load constellation progression", loadError)
        if (!cancelled) setError(loadError instanceof Error ? loadError.message : "Could not load character progression.")
      }
    })()

    return () => { cancelled = true }
  }, [characterId, character?.alignment_catalog_id, character?.user_id, catalogLoaded, loadCharacter])

  const cg = Number(data?.secondaryStats.cg ?? 0)
  const sp = Number(data?.secondaryStats.sp ?? 0)
  const initialCatalogId = character?.alignment_catalog_id ?? null
  const selectedCatalog = catalogs.find((catalog) => catalog.id === selectedCatalogId) ?? null

  const ownedModulesById = useMemo(() => {
    const byCatalogAndId: Record<string, CharacterModule> = {}
    for (const entry of data?.modules ?? []) {
      const catalogId = moduleCatalogId(entry)
      if (!catalogId) continue
      byCatalogAndId[moduleKey(catalogId, entry.module_id)] = entry
    }
    return byCatalogAndId
  }, [data?.modules])

  const levelInfoByCatalog = useMemo(() => {
    const map: Record<string, { used: number; total: number; invested: number }> = {}
    for (const catalog of catalogs) {
      const invested = progress.find((entry) => entry.catalog_id === catalog.id)?.cg_invested ?? 0
      // Perk levels are a separate budget. Stat progressions never fill this allowance.
      const used = calculateCatalogLevelsUsed({
        catalogId: catalog.id,
        characterPerks: data?.perks ?? [],
        perks,
        cores: astralCores,
        statModifiers: data?.statModifiers ?? [],
        statTree: catalog.stat_tree,
      })
      map[catalog.id] = { used, total: Math.floor(invested / 3), invested }
    }
    return map
  }, [catalogs, progress, data?.perks, data?.statModifiers, perks, astralCores])

  const pricingModifiers = NO_PRICING_MODIFIERS
  const getModulePrice = useCallback((module: Module, catalog: Catalog) => {
    return calculateCatalogItemPrice({
      tier: module.tier,
      catalogId: catalog.id,
      characterAlignmentCatalogId: initialCatalogId,
      characterAlignmentPosition: character?.alignment_position,
      catalogs,
      category: "module",
      modifiers: pricingModifiers,
    })
  }, [initialCatalogId, character?.alignment_position, catalogs, pricingModifiers])

  const getClassPrice = useCallback((core: AstralCore) => {
    if (!core.catalog_id) return null
    return calculateCatalogItemPrice({
      tier: 5,
      catalogId: core.catalog_id,
      characterAlignmentCatalogId: initialCatalogId,
      characterAlignmentPosition: character?.alignment_position,
      catalogs,
      category: "class",
      modifiers: pricingModifiers,
    })
  }, [initialCatalogId, character?.alignment_position, catalogs, pricingModifiers])

  const selectedLevels = selectedCatalogId
    ? levelInfoByCatalog[selectedCatalogId] ?? { used: 0, total: 0, invested: 0 }
    : { used: 0, total: 0, invested: 0 }

  const syncCharacter = useCallback(async (message: string) => {
    if (!character?.user_id) return
    try {
      await runSync(character.user_id)
    } catch {
      setNotice(`${message} It is saved locally and will sync when the connection is available.`)
    }
  }, [character?.user_id])

  const handleInitialCoreSelect = async (coreId: string | null) => {
    if (!characterId || !coreId || !character) return
    setError(null)
    setNotice(null)
    try {
      await assignInitialAstralCoreToCharacter(characterId, coreId)
      await loadCharacter(characterId)
      await refreshCharacterLaboratoryData(characterId)
      setSelectedCatalogId(null)
      await refreshProgress()
      void syncCharacter("Starting Astral Core assigned.")
    } catch (assignError) {
      setError(assignError instanceof Error ? assignError.message : "Could not assign the starting Astral Core.")
    }
  }

  const handleToggleModule = async (module: Module, catalog: Catalog) => {
    if (!character || busyModuleId) return
    const ownershipKey = moduleKey(catalog.id, module.id)
    const existing = ownedModulesById[ownershipKey]
    setBusyModuleId(ownershipKey)
    setError(null)
    setNotice(null)

    try {
      if (existing) {
        if (!isPurchasedModule(existing)) {
          setNotice("This module was granted by the class and cannot be cancelled here.")
          return
        }
        const cancellation = await cancelCharacterModulePurchase({
          characterId: character.id,
          moduleId: module.id,
          catalogId: catalog.id,
        })
        await refreshCharacterLaboratoryData(character.id)
        await refreshProgress()
        setNotice(`${module.name} removed from this catalog. ${cancellation.refunded} CG refunded.`)
        void syncCharacter(`${module.name} purchase cancelled.`)
      } else {
        const cost = getModulePrice(module, catalog)
        if (cost === null) throw new Error("The module price could not be calculated.")
        if (cg < cost) throw new Error(`Not enough CG. ${module.name} costs ${cost} CG.`)

        const purchase = await purchaseCharacterModule({
          characterId: character.id,
          moduleId: module.id,
          catalogId: catalog.id,
          modifiers: pricingModifiers,
        })
        await refreshCharacterLaboratoryData(character.id)
        await refreshProgress()
        setNotice(`${module.name} added to this catalog for ${purchase.cost} CG.`)
        void syncCharacter(`${module.name} purchased.`)
      }
    } catch (toggleError) {
      setError(toggleError instanceof Error ? toggleError.message : "The module could not be updated.")
    } finally {
      setBusyModuleId(null)
    }
  }

  const handleUnlockClass = async (core: AstralCore) => {
    if (!character || !core.catalog_id || busyCoreId || core.id === character.initial_astral_core_id) return
    setBusyCoreId(core.id)
    setError(null)
    setNotice(null)
    try {
      // Resolve the configured reward definition before creating its character_perks FK.
      if (core.unlock_rewards_config?.unlock_perk_id) {
        const perkRows = await fetchPerksByIds([core.unlock_rewards_config.unlock_perk_id])
        if (!perkRows.some((perk) => perk.id === core.unlock_rewards_config?.unlock_perk_id)) {
          throw new Error("This class references an unlock perk that is missing from the Perks catalog. Fix its reward configuration before unlocking the class.")
        }
      }
      const result = await purchaseCharacterCoreClass({
        characterId: character.id,
        coreId: core.id,
        catalogId: core.catalog_id,
        modifiers: pricingModifiers,
      })
      await ensureCharacterStatTreeRootRewards(character.id)
      await refreshCharacterLaboratoryData(character.id)
      await refreshProgress()
      const rewards = [
        result.modulesGranted ? `${result.modulesGranted} module(s)` : "",
        result.perkGranted ? "1 perk" : "",
      ].filter(Boolean)
      setNotice(`${core.name} unlocked for ${result.cost} CG.${rewards.length ? ` Rewards added: ${rewards.join(", ")}.` : ""}`)
      void syncCharacter(`${core.name} class unlocked.`)
    } catch (unlockError) {
      setError(unlockError instanceof Error ? unlockError.message : "The class could not be unlocked.")
    } finally {
      setBusyCoreId(null)
    }
  }

  const handlePurchasePerk = async (perk: Perk, core: AstralCore) => {
    if (!character || !core.catalog_id || busyPerkId) return
    setBusyPerkId(perk.id)
    setError(null)
    setNotice(null)
    try {
      const result = await purchaseCharacterPerk({
        characterId: character.id,
        perkId: perk.id,
        coreId: core.id,
        catalogId: core.catalog_id,
      })
      await refreshCharacterLaboratoryData(character.id)
      setNotice(result.earned
        ? `${perk.name} earned. Levels ${result.levelsUsed}/${result.totalLevels} are now committed.`
        : `${perk.name} removed. ${result.levelCost} levels released (${result.levelsUsed}/${result.totalLevels} used).`)
      void syncCharacter(result.earned ? `${perk.name} earned.` : `${perk.name} removed.`)
    } catch (purchaseError) {
      setError(purchaseError instanceof Error ? purchaseError.message : "The perk or restriction could not be earned.")
    } finally {
      setBusyPerkId(null)
    }
  }

  const handlePurchaseStatNode = async (node: StatTreeNode, selectedStat?: PrimaryStatTreeStat) => {
    if (!character || !selectedCatalog || busyStatNodeId) return
    setBusyStatNodeId(node.id)
    setError(null)
    setNotice(null)
    try {
      const result = await purchaseCharacterStatTreeNode({
        characterId: character.id,
        catalogId: selectedCatalog.id,
        nodeId: node.id,
        selectedStat,
      })
      await refreshCharacterLaboratoryData(character.id)
      setNotice(result.owned
        ? `${result.effectiveStat.toUpperCase()} ${node.value > 0 ? `+${node.value}` : node.value} unlocked. Stat progressions ${result.levelsUsed}/${result.totalLevels}.`
        : `${result.effectiveStat.toUpperCase()} progression removed. ${result.levelsUsed}/${result.totalLevels} stat progressions remain in use.`)
      void syncCharacter(result.owned
        ? `${node.stat.toUpperCase()} stat star unlocked.`
        : `${node.stat.toUpperCase()} stat star removed.`)
    } catch (purchaseError) {
      setError(purchaseError instanceof Error ? purchaseError.message : "The stat upgrade could not be unlocked.")
    } finally {
      setBusyStatNodeId(null)
    }
  }

  const ownedStatNodeIds = useMemo(() => {
    const catalog = catalogs.find((entry) => entry.id === selectedCatalogId)
    if (!catalog) return []
    const nodeIds = new Set((catalog.stat_tree?.nodes ?? []).map((node) => node.id))
    return (data?.statModifiers ?? [])
      .filter((modifier) => modifier.source_type === "stat_progression" &&
        (modifier.catalog_id === selectedCatalogId || nodeIds.has(modifier.source_id)))
      .map((modifier) => modifier.source_id)
  }, [data?.statModifiers, catalogs, selectedCatalogId])
  const ownedStatByNodeId = useMemo(() => Object.fromEntries((data?.statModifiers ?? [])
    .filter((modifier) => modifier.source_type === "stat_progression" && ownedStatNodeIds.includes(modifier.source_id))
    .map((modifier) => [modifier.source_id, modifier.stat] as const)), [data?.statModifiers, ownedStatNodeIds])

  const ringCatalogs = useMemo(() => catalogs
    .filter((catalog) => !catalog.is_central)
    .sort((a, b) => (a.alignment_position ?? 999) - (b.alignment_position ?? 999) || a.name.localeCompare(b.name)), [catalogs])

  const navigateConstellation = (direction: -1 | 1) => {
    if (!selectedCatalog || selectedCatalog.is_central) return
    const index = ringCatalogs.findIndex((catalog) => catalog.id === selectedCatalog.id)
    if (index < 0 || ringCatalogs.length < 2) return
    const nextIndex = (index + direction + ringCatalogs.length) % ringCatalogs.length
    setSelectedCatalogId(ringCatalogs[nextIndex].id)
    setError(null)
    setNotice(null)
  }

  if (!data) return <p className="character-section-empty">Select a character to open the Laboratory.</p>

  if (!catalogLoaded || !modulesLoaded || !perksLoaded) {
    const loadError = catalogError || modulesError
    return (
      <div className="laboratory-loading">
        {loadError ? (
          <>
            <p>Could not load the constellation market: {loadError}</p>
            <button type="button" className="laboratory-retry" onClick={() => {
              void loadCatalogs(true)
              void loadModules(true)
              void loadPerks(true)
            }}>Retry</button>
          </>
        ) : "Loading the constellation market…"}
      </div>
    )
  }

  if (!initialCatalogId) {
    return (
      <div className="laboratory-starting-core">
        <header className="laboratory-header">
          <div><span className="character-section-eyebrow">Character progression</span><h2>Laboratory</h2></div>
          <div className="laboratory-currencies"><span>CG <strong>{cg}</strong></span><span>SP <strong>{sp}</strong></span></div>
        </header>
        <p className="laboratory-intro">Choose an initial Astral Core to establish the character's alignment and receive its creation and unlock rewards.</p>
        <InitialAstralCoreSelector value={character?.initial_astral_core_id ?? null} onChange={handleInitialCoreSelect} />
        {error && <p className="laboratory-message is-error" role="alert">{error}</p>}
      </div>
    )
  }

  const unlockedCatalogIds = new Set(
    astralCores
      .filter((core) => core.catalog_id && unlockedCoreIds.includes(core.id))
      .map((core) => core.catalog_id as string),
  )
  for (const module of data.modules ?? []) {
    if (!isPurchasedModule(module)) continue
    const catalogId = moduleCatalogId(module)
    if (catalogId) unlockedCatalogIds.add(catalogId)
  }

  const dimmedCatalogIds = catalogs
    .filter((catalog) => catalog.id !== initialCatalogId && !unlockedCatalogIds.has(catalog.id))
    .map((catalog) => catalog.id)

  return (
    <div className="character-laboratory">
      <header className="laboratory-header">
        <div className="laboratory-class-progress-list" aria-label="Class level progress">
          {catalogs
            .filter((catalog) => (levelInfoByCatalog[catalog.id]?.total ?? 0) > 0)
            .map((catalog) => {
              const classProgress = levelInfoByCatalog[catalog.id]
              const cgTowardNextLevel = Math.max(0, classProgress.invested % 3)
              return <div className="laboratory-class-progress" key={catalog.id} style={{ "--laboratory-class-color": catalog.color || "#7798bd" } as React.CSSProperties} title={catalog.name}>
                <div className="laboratory-class-progress-heading"><span>{catalog.name}</span><strong>Lv. {classProgress.total}</strong></div>
                <div className="laboratory-class-progress-segments" role="progressbar" aria-label={`${catalog.name} CG toward next level`} aria-valuemin={0} aria-valuemax={3} aria-valuenow={cgTowardNextLevel}>
                  {[0, 1, 2].map((segment) => <span key={segment} className={segment < cgTowardNextLevel ? "is-filled" : ""} />)}
                </div>
              </div>
            })}
        </div>
        <div className="laboratory-header-status">
          <div className="laboratory-currencies"><span>CG <strong>{cg}</strong></span><span>SP <strong>{sp}</strong></span></div>
        </div>
      </header>

      {error && <p className="laboratory-message is-error" role="alert">{error}</p>}
      {notice && <p className="laboratory-message" role="status">{notice}</p>}

      {selectedCatalog ? (
        <LaboratoryConstellationView
          catalog={selectedCatalog}
          cores={coresByCatalog[selectedCatalog.id] ?? []}
          modules={(selectedCatalog.modules ?? [])
            .map((moduleId) => modulesById[moduleId])
            .filter((module): module is Module => Boolean(module))}
          ownedModulesById={ownedModulesById}
          ownedPerkIds={(data.perks ?? []).map((entry) => entry.perk_id)}
          ownedCoreIds={unlockedCoreIds}
          initialAstralCoreId={character?.initial_astral_core_id ?? null}
          cgBalance={cg}
          levelsUsed={selectedLevels.used}
          totalLevels={selectedLevels.total}
          ownedStatNodeIds={ownedStatNodeIds}
          ownedStatByNodeId={ownedStatByNodeId}
          busyStatNodeId={busyStatNodeId}
          busyModuleId={busyModuleId}
          busyCoreId={busyCoreId}
          busyPerkId={busyPerkId}
          getModulePrice={getModulePrice}
          getClassPrice={getClassPrice}
          onToggleModule={(module) => { void handleToggleModule(module, selectedCatalog) }}
          onUnlockClass={(core) => { void handleUnlockClass(core) }}
          onPurchasePerk={(perk, core) => { void handlePurchasePerk(perk, core) }}
          onPurchaseStatNode={(node, selectedStat) => { void handlePurchaseStatNode(node, selectedStat) }}
          onBack={() => { setSelectedCatalogId(null); setError(null); setNotice(null) }}
          onPrevious={() => navigateConstellation(-1)}
          onNext={() => navigateConstellation(1)}
        />
      ) : (
        <section className="laboratory-wheel-stage">
          <ConstellationWheel
            catalogs={catalogs}
            coresByCatalog={coresByCatalog}
            onSelect={(catalog) => { setSelectedCatalogId(catalog.id); setError(null); setNotice(null) }}
            anchorCatalogId={initialCatalogId}
            dimmedCatalogIds={dimmedCatalogIds}
          />
        </section>
      )}
    </div>
  )
}
