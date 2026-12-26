import { useEffect, useMemo, useState } from "react"
import type { AstralCore, CharacterModule, Module, Perk, StatTreeNode, PrimaryStatTreeStat, LaboratoryConstellationViewProps, LaboratoryViewMode } from "../../../types/Types"
import { getReachableStatTreeNodeIds, PRIMARY_STAT_TREE_STATS } from "../../../types/Types"
import { usePerkStore } from "../../../db/store/PerkStore"
import { useModuleStore } from "../../../db/store/ModuleStore"
import { fetchModulesByIds } from "../../../services/ModuleService"
import { fetchPerksByIds } from "../../../services/PerkService"
import ModuleIcon from "../../ui/ModuleIcon"
import RichText from "../../ui/RichText"
import TierDots from "../../ui/TierDots"
import PersistedDisclosure from "../../ui/PersistedDisclosure"
import AstralCoreMenu from "../Catalog/constellations/AstralCoreMenu"
import ModuleIconOnly from "../Catalog/constellations/ModuleIconOnly"
import StatTreeView from "../Catalog/constellations/StatTreeView"
import ModuleDetail from "../Catalog/modules/ModuleDetail"
import PerkDetail from "../Catalog/perks/PerkDetail"
import ContentDetailModal from "../../ui/ContentDetailModal"
import "../../styles/ConstellationTierDisclosure.scss"
import "../../styles/ConstellationZoomDome.scss"

const TIERS = [1, 2, 3, 4, 5] as const
const MODULE_TYPE_ORDER: Record<string, number> = { effect: 0, range: 1, special: 2 }

function ArrowIcon({ direction }: { direction: "left" | "right" }) {
  return (
    <svg width={28} height={28} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {direction === "left"
        ? <polyline points="15 18 9 12 15 6" />
        : <polyline points="9 18 15 12 9 6" />}
    </svg>
  )
}

function moduleKey(catalogId: string, moduleId: string) {
  return `${catalogId}::${moduleId}`
}

function isPurchased(entry: CharacterModule | undefined): boolean {
  if (!entry) return false
  return entry.is_purchase === true || Number(entry.purchase_cost ?? 0) > 0
}

export default function LaboratoryConstellationView({
  catalog,
  cores,
  modules,
  ownedModulesById,
  ownedPerkIds,
  ownedCoreIds,
  initialAstralCoreId,
  cgBalance,
  levelsUsed,
  totalLevels,
  ownedStatNodeIds,
  ownedStatByNodeId,
  busyStatNodeId,
  busyModuleId,
  busyCoreId,
  busyPerkId,
  getModulePrice,
  getClassPrice,
  onToggleModule,
  onUnlockClass,
  onPurchasePerk,
  onPurchaseStatNode,
  onBack,
  onPrevious,
  onNext,
}: LaboratoryConstellationViewProps) {
  const [mode, setMode] = useState<LaboratoryViewMode>("modules")
  const [openCore, setOpenCore] = useState<AstralCore | null>(null)
  const [selectedModule, setSelectedModule] = useState<Module | null>(null)
  const [selectedPerk, setSelectedPerk] = useState<Perk | null>(null)
  const [pendingStatNode, setPendingStatNode] = useState<StatTreeNode | null>(null)

  const perkLoaded = usePerkStore((state) => state.loaded)
  const loadPerks = usePerkStore((state) => state.load)
  const perksByCore = usePerkStore((state) => state.byCore)

  useEffect(() => {
    if (!perkLoaded) void loadPerks()
  }, [perkLoaded, loadPerks])

  const CatalogAwareModuleDetail = useMemo(() => {
    return function LaboratoryModuleDetail({ item }: { item: Module }) {
      return <ModuleDetail item={item} catalogContext={catalog} />
    }
  }, [catalog])

  const color = catalog.color || "#7aa2f7"
  const isCentral = catalog.is_central === true
  const modulesByTier = useMemo(() => {
    const grouped = new Map<number, Module[]>()
    for (const tier of TIERS) grouped.set(tier, [])
    for (const module of modules) {
      const tier = grouped.has(module.tier) ? module.tier : 1
      grouped.get(tier)!.push(module)
    }
    for (const list of grouped.values()) {
      list.sort((a, b) =>
        (MODULE_TYPE_ORDER[a.module_type] ?? 9) - (MODULE_TYPE_ORDER[b.module_type] ?? 9) ||
        a.name.localeCompare(b.name),
      )
    }
    return grouped
  }, [modules])

  const classIsUnlocked = (core: AstralCore) =>
    core.id === initialAstralCoreId || ownedCoreIds.includes(core.id)

  // Stat progression has its own allowance: one stat node for every level.
  // These purchases are independent of the levels committed to perks.
  const statProgressionsUsed = new Set(ownedStatNodeIds).size
  const reachableStatNodes = getReachableStatTreeNodeIds(
    catalog.stat_tree,
    [...ownedCoreIds, ...(initialAstralCoreId ? [initialAstralCoreId] : [])],
    ownedStatNodeIds,
  )
  const availableStatUpgradeCount = Math.min(
    Math.max(0, totalLevels - statProgressionsUsed),
    reachableStatNodes.size,
  )

  const handleStatNodeClick = (node: StatTreeNode) => {
    if (node.stat === "stat" && !ownedStatNodeIds.includes(node.id)) {
      setPendingStatNode(node)
      return
    }
    onPurchaseStatNode(node)
  }

  const choosePrimaryStat = (stat: PrimaryStatTreeStat) => {
    const node = pendingStatNode
    setPendingStatNode(null)
    if (node) onPurchaseStatNode(node, stat)
  }

  const openCoreWithPerks = (core: AstralCore) => {
    if (!perkLoaded) void loadPerks()
    setOpenCore(core)

    // Reward definitions may be hidden from the active catalogue query, but
    // their IDs are explicitly referenced by the Astral Core configuration.
    void (async () => {
      const moduleIds = core.unlock_rewards_config?.unlock_module_ids ?? []
      const perkId = core.unlock_rewards_config?.unlock_perk_id
      const [rewardModules, rewardPerks] = await Promise.all([
        fetchModulesByIds(moduleIds),
        perkId ? fetchPerksByIds([perkId]) : Promise.resolve([]),
      ])

      if (rewardModules.length) {
        const moduleState = useModuleStore.getState()
        const byId = { ...moduleState.byId }
        for (const module of rewardModules) byId[module.id] = module
        useModuleStore.setState({ modules: Object.values(byId), byId, loaded: true })
      }

      if (rewardPerks.length) {
        const perkState = usePerkStore.getState()
        const perks = [...perkState.perks]
        const byId = { ...perkState.byId }
        const byCore = { ...perkState.byCore }
        for (const perk of rewardPerks) {
          byId[perk.id] = perk
          if (!perks.some((entry) => entry.id === perk.id)) perks.push(perk)
          if (perk.astral_core_id) {
            const corePerks = byCore[perk.astral_core_id] ?? []
            if (!corePerks.some((entry) => entry.id === perk.id)) {
              byCore[perk.astral_core_id] = [...corePerks, perk]
            }
          }
        }
        usePerkStore.setState({ perks, byId, byCore, loaded: true })
      }
    })().catch((error) => console.warn("Could not load one or more Astral Core unlock reward definitions", error))
  }

  const renderModule = (module: Module) => {
    const ownershipKey = moduleKey(catalog.id, module.id)
    const owned = ownedModulesById[ownershipKey]
    const purchased = isPurchased(owned)
    const nonShopOwned = Boolean(owned) && !purchased
    const price = getModulePrice(module, catalog)
    const busy = busyModuleId === ownershipKey
    const canAfford = price !== null && cgBalance >= price
    const value = owned
      ? purchased ? `↶ ${Math.ceil(Number(owned.purchase_cost ?? 0))} CG` : "0 CG"
      : `${price ?? "—"} CG`
    const title = owned
      ? purchased
        ? `${module.name}: cancel this catalog purchase and refund ${Math.ceil(Number(owned.purchase_cost ?? 0))} CG.`
        : `${module.name}: already granted to the Self Core; it cannot be cancelled here.`
      : `${module.name}: ${price ?? "—"} CG.`

    return (
      <div
        key={ownershipKey}
        className={[
          "laboratory-module-entry",
          owned ? "is-owned" : "is-unowned",
          purchased ? "is-purchased" : "",
          nonShopOwned ? "is-initial" : "",
          !owned && !canAfford ? "is-unaffordable" : "",
          busy ? "is-busy" : "",
        ].filter(Boolean).join(" ")}
        title={busy ? `${module.name}: saving…` : title}
        aria-label={`${module.name}, ${value}`}
      >
        <ModuleIconOnly
          module={module}
          catalog={catalog}
          selected={Boolean(owned)}
          onClick={() => onToggleModule(module)}
          disabled={nonShopOwned || busy || (!owned && !canAfford)}
        />
      </div>
    )
  }

  const getTierValues = (tierModules: Module[]) => {
    const firstModule = tierModules[0]
    if (!firstModule) return null
    const price = getModulePrice(firstModule, catalog)
    return (
      <span className="laboratory-tier-values" aria-label="Module cost">
        <small className="laboratory-tier-value">{price === null ? "—" : price} CG</small>
      </span>
    )
  }

  return (
    <div className="constellation-view laboratory-constellation-view">
      <div className="cv-toolbar">
        <button type="button" className="constellation-back-btn" onClick={onBack}>← All constellations</button>
        <div className="constellation-mode-toggle">
          <button type="button" className={mode === "modules" ? "is-active" : ""} onClick={() => setMode("modules")}>Modules</button>
          <button type="button" className={mode === "stats" ? "is-active" : ""} onClick={() => setMode("stats")}>Stats</button>
        </div>
      </div>

      {mode === "stats" && availableStatUpgradeCount > 0 && (
        <div
          className="stat-tree-available-notice"
          style={{ "--stat-tree-notice-color": color } as React.CSSProperties}
          role="status"
        >
          <strong>{availableStatUpgradeCount}</strong> stat progression{availableStatUpgradeCount === 1 ? "" : "s"} available
        </div>
      )}

      <div className="cv-dome-wrapper">
        <svg className="cv-dome" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMin slice" aria-hidden="true">
          <defs>
            <linearGradient id="laboratory-cv-dome-gradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.28} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <path d="M 0,440 Q 800,-240 1600,440 L 1600,900 L 0,900 Z" fill="url(#laboratory-cv-dome-gradient)" />
          <path d="M 0,440 Q 800,-240 1600,440" fill="none" stroke={color} strokeWidth={2} strokeOpacity={0.55} />
        </svg>

        <header className="cv-header">
          {!isCentral && <button type="button" className="cv-arrow cv-arrow--left" onClick={onPrevious} aria-label="Previous constellation"><ArrowIcon direction="left" /></button>}
          <div className="cv-title">
            <h1 style={{ color }}>{catalog.name}</h1>
            {catalog.description && <p className="cv-subtitle"><RichText text={catalog.description} /></p>}
            <span className="laboratory-constellation-alignment">
              Alignment {catalog.alignment_position ?? "—"} · Perk levels {levelsUsed}/{totalLevels} · Stat progressions {statProgressionsUsed}/{totalLevels}
            </span>
          </div>
          {!isCentral && <button type="button" className="cv-arrow cv-arrow--right" onClick={onNext} aria-label="Next constellation"><ArrowIcon direction="right" /></button>}
        </header>

        <div className="cv-body">
          {mode === "modules" ? (
            <section className="cv-modules-shop laboratory-modules-shop">
              {TIERS.map((tier) => {
                const tierModules = modulesByTier.get(tier) ?? []
                if (tierModules.length === 0) return null
                return (
                  <div key={tier} className="cv-tier">
                    <PersistedDisclosure
                      storageKey={`laboratory:${catalog.id}:modules:tier:${tier}`}
                      title={
                        <span className="laboratory-tier-header-title">
                          <span className="laboratory-tier-name"><TierDots tier={tier} size={9} /><span>Tier {tier}</span></span>
                          {getTierValues(tierModules)}
                        </span>
                      }
                      className="cv-tier-disclosure"
                      headerClassName="laboratory-tier-disclosure-header"
                      indicator="chevron"
                    >
                      <div className="cv-tier-icons laboratory-tier-icons">
                        {tierModules.map(renderModule)}
                      </div>
                    </PersistedDisclosure>
                    <svg className="cv-tier-divider" viewBox="0 0 900 8" preserveAspectRatio="none" aria-hidden="true">
                      <path d="M 0,6 Q 450,0 900,6" fill="none" stroke={color} strokeWidth={1.5} strokeOpacity={0.35} />
                    </svg>
                  </div>
                )
              })}
              {modules.length === 0 && <p className="laboratory-empty">No modules are assigned to this constellation.</p>}
            </section>
          ) : (
            <StatTreeView
              catalog={catalog}
              cores={cores}
              interactive
              initialAstralCoreId={initialAstralCoreId}
              unlockedCoreIds={ownedCoreIds}
              ownedNodeIds={ownedStatNodeIds}
              ownedStatByNodeId={ownedStatByNodeId}
              // The StatTreeView allowance is progression count, not perk levels used.
              levelsUsed={statProgressionsUsed}
              totalLevels={totalLevels}
              busyNodeId={busyStatNodeId}
              onNodeClick={handleStatNodeClick}
            />
          )}

          {cores.length > 0 && (
            <section className="cv-cores">
              <div className="cv-cores-label">Astral Core classes · unlock a class to earn its perks</div>
              <div className="cv-cores-list">
                {cores.map((core) => {
                  const unlocked = classIsUnlocked(core)
                  return (
                    <button
                      key={core.id}
                      type="button"
                      className={`astral-core-chip${unlocked ? " is-owned" : " is-unowned"}`}
                      style={{ "--core-color": color } as React.CSSProperties}
                      onClick={() => openCoreWithPerks(core)}
                    >
                      <span className="astral-core-chip-icon">{core.icon ? <ModuleIcon icon={core.icon} alt="" size={20} /> : "◆"}</span>
                      <span className="astral-core-chip-name">{core.name}</span>
                    </button>
                  )
                })}
              </div>
            </section>
          )}
        </div>
      </div>

      {openCore && (
        <AstralCoreMenu
          core={openCore}
          perks={perksByCore[openCore.id] ?? []}
          ownedPerkIds={ownedPerkIds}
          ownedModuleIds={Object.keys(ownedModulesById)}
          isClassUnlocked={classIsUnlocked(openCore)}
          initialAstralCoreId={initialAstralCoreId}
          classPrice={getClassPrice(openCore)}
          cgBalance={cgBalance}
          classBusy={busyCoreId === openCore.id}
          onUnlockClass={onUnlockClass}
          levelsUsed={levelsUsed}
          totalLevels={totalLevels}
          busyPerkId={busyPerkId}
          onPurchasePerk={onPurchasePerk}
          onPerkClick={setSelectedPerk}
          onModuleClick={setSelectedModule}
          onClose={() => setOpenCore(null)}
        />
      )}

      {pendingStatNode && (
        <div className="stat-tree-choice-backdrop" role="presentation" onClick={() => setPendingStatNode(null)}>
          <section className="stat-tree-choice-dialog" role="dialog" aria-modal="true" aria-labelledby="stat-tree-choice-title" onClick={(event) => event.stopPropagation()}>
            <span className="stat-tree-choice-kicker">STAT UPGRADE</span>
            <h2 id="stat-tree-choice-title">Choose a primary stat</h2>
            <p>This progression grants +{pendingStatNode.value} to one of your five primary stats. Choose which stat receives the increase.</p>
            <div className="stat-tree-choice-options">
              {PRIMARY_STAT_TREE_STATS.map((stat) => (
                <button key={stat} type="button" onClick={() => choosePrimaryStat(stat)}>
                  <strong>{stat.toUpperCase()}</strong><small>+{pendingStatNode.value}</small>
                </button>
              ))}
            </div>
            <button type="button" className="stat-tree-choice-cancel" onClick={() => setPendingStatNode(null)}>Cancel</button>
          </section>
        </div>
      )}

      <ContentDetailModal item={selectedModule} DetailView={CatalogAwareModuleDetail} onClose={() => setSelectedModule(null)} />
      <ContentDetailModal item={selectedPerk} DetailView={PerkDetail} onClose={() => setSelectedPerk(null)} />
    </div>
  )
}
