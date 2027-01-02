import { useMemo, useState } from "react"
import type { AstralCore, Catalog, Module, Perk } from "../../../../types/Types"
import TierDots from "../../../ui/TierDots"
import ModuleIcon from "../../../ui/ModuleIcon"
import RichText from "../../../ui/RichText"
import ModuleDetail from "../modules/ModuleDetail"
import PerkDetail from "../perks/PerkDetail"
import ContentDetailModal from "../../../ui/ContentDetailModal"
import AstralCoreMenu from "./AstralCoreMenu"
import StatTreeView from "./StatTreeView"
import ModuleIconOnly from "./ModuleIconOnly"
import PersistedDisclosure from "../../../ui/PersistedDisclosure"
import { resolveModuleVariant } from "../../../../services/moduleVariants"
import "../../../styles/ConstellationTierDisclosure.scss"
import "../../../styles/ConstellationZoomDome.scss"
import "../../../styles/CatalogVariantControls.scss"
import { usePerkStore } from "../../../../db/store/PerkStore"

interface ConstellationViewProps {
  catalog: Catalog
  cores: AstralCore[]
  /** Canonical modules. The view resolves overlays only for presentation. */
  modules: Module[]
  onBack: () => void
  onPrevious: () => void
  onNext: () => void
}

type ViewMode = "modules" | "stats"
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

export default function ConstellationView({ catalog, cores, modules, onBack, onPrevious, onNext }: ConstellationViewProps) {
  const [mode, setMode] = useState<ViewMode>("modules")
  const [openCore, setOpenCore] = useState<AstralCore | null>(null)
  const [selectedModule, setSelectedModule] = useState<Module | null>(null)
  const [selectedPerk, setSelectedPerk] = useState<Perk | null>(null)

  const CatalogAwareModuleDetail = useMemo(() => {
    return function CatalogModuleDetail({ item }: { item: Module }) {
      // Pass the canonical base row so the detail panel can switch between
      // overlays without accidentally applying one overlay on top of another.
      // Base is implicit in the catalog view, so only constellation versions are selectable.
      return <ModuleDetail item={item} catalogContext={catalog} hideBaseVersion />
    }
  }, [catalog])

  const color = catalog.color || "#7aa2f7"
  const isCentral = catalog.is_central === true
  const modulesByTier = useMemo(() => {
    const grouped = new Map<number, Module[]>()
    for (const tier of TIERS) grouped.set(tier, [])
    for (const baseModule of modules) {
      const displayed = resolveModuleVariant(baseModule, catalog.id)
      const tier = grouped.has(displayed.tier) ? displayed.tier : 1
      grouped.get(tier)!.push(baseModule)
    }
    for (const list of grouped.values()) {
      list.sort((a, b) => {
        const av = resolveModuleVariant(a, catalog.id)
        const bv = resolveModuleVariant(b, catalog.id)
        return (MODULE_TYPE_ORDER[av.module_type] ?? 9) - (MODULE_TYPE_ORDER[bv.module_type] ?? 9) || av.name.localeCompare(bv.name)
      })
    }
    return grouped
  }, [modules, catalog.id])

  const perkLoaded = usePerkStore((state) => state.loaded)
  const loadPerks = usePerkStore((state) => state.load)
  const perksByCore = usePerkStore((state) => state.byCore)
  const openCoreWithPerks = (core: AstralCore) => {
    if (!perkLoaded) void loadPerks()
    setOpenCore(core)
  }

  return (
    <div className="constellation-view">
      <div className="cv-toolbar">
        <button type="button" className="constellation-back-btn" onClick={onBack}>← Todas las constelaciones</button>
        <div className="constellation-mode-toggle">
          <button type="button" className={mode === "modules" ? "is-active" : ""} onClick={() => setMode("modules")}>Módulos</button>
          <button type="button" className={mode === "stats" ? "is-active" : ""} onClick={() => setMode("stats")}>Stats</button>
        </div>
      </div>

      <div className="cv-dome-wrapper">
        <svg className="cv-dome" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMin slice" aria-hidden="true">
          <defs>
            <linearGradient id="cv-dome-gradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.28} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <path d="M 0,440 Q 800,-240 1600,440 L 1600,900 L 0,900 Z" fill="url(#cv-dome-gradient)" />
          <path d="M 0,440 Q 800,-240 1600,440" fill="none" stroke={color} strokeWidth={2} strokeOpacity={0.55} />
        </svg>

        <header className="cv-header">
          {!isCentral && <button type="button" className="cv-arrow cv-arrow--left" onClick={onPrevious} aria-label="Constelación anterior"><ArrowIcon direction="left" /></button>}
          <div className="cv-title">
            <h1 style={{ color }}>{catalog.name}</h1>
            {catalog.description && <p className="cv-subtitle"><RichText text={catalog.description} /></p>}
          </div>
          {!isCentral && <button type="button" className="cv-arrow cv-arrow--right" onClick={onNext} aria-label="Siguiente constelación"><ArrowIcon direction="right" /></button>}
        </header>

        <div className="cv-body">
          {cores.length > 0 && (
            <section className="cv-cores">
              <div className="cv-cores-label">Astral Cores</div>
              <div className="cv-cores-list">
                {cores.map((core) => (
                  <button
                    key={core.id}
                    type="button"
                    className="astral-core-chip"
                    style={{ "--core-color": color } as React.CSSProperties}
                    onClick={() => openCoreWithPerks(core)}
                  >
                    <span className="astral-core-chip-icon">{core.icon ? <ModuleIcon icon={core.icon} alt="" size={20} /> : "◆"}</span>
                    <span className="astral-core-chip-name">{core.name}</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {mode === "modules" ? (
            <section className="cv-modules-shop">
              {TIERS.map((tier) => {
                const list = modulesByTier.get(tier) ?? []
                if (!list.length) return null
                return (
                  <div key={tier} className="cv-tier">
                    <PersistedDisclosure
                      storageKey={`constellation:${catalog.id}:modules:tier:${tier}`}
                      title={<TierDots tier={tier} size={9} />}
                      className="cv-tier-disclosure"
                      indicator="chevron"
                    >
                      <div className="cv-tier-icons">
                        {list.map((module) => (
                          <ModuleIconOnly
                            key={module.id}
                            module={module}
                            catalog={catalog}
                            onClick={() => setSelectedModule(module)}
                            selected={selectedModule?.id === module.id}
                          />
                        ))}
                      </div>
                    </PersistedDisclosure>
                    <svg className="cv-tier-divider" viewBox="0 0 900 8" preserveAspectRatio="none" aria-hidden="true">
                      <path d="M 0,6 Q 450,0 900,6" fill="none" stroke={color} strokeWidth={1.5} strokeOpacity={0.35} />
                    </svg>
                  </div>
                )
              })}
            </section>
          ) : (
            <StatTreeView catalog={catalog} cores={cores} />
          )}
        </div>
      </div>

      {openCore && (
        <AstralCoreMenu
          core={openCore}
          perks={perksByCore[openCore.id] ?? []}
          onPerkClick={setSelectedPerk}
          onModuleClick={setSelectedModule}
          onClose={() => { if (!selectedModule && !selectedPerk) setOpenCore(null) }}
        />
      )}
      <ContentDetailModal item={selectedModule} DetailView={CatalogAwareModuleDetail} onClose={() => setSelectedModule(null)} />
      <ContentDetailModal item={selectedPerk} DetailView={PerkDetail} onClose={() => setSelectedPerk(null)} />
    </div>
  )
}
