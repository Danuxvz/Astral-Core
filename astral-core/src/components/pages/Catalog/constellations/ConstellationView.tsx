import { useMemo, useState } from "react"
import type { AstralCore, Catalog, Module, Perk } from "../../../../types/Types"
import TierDots from "../../../ui/TierDots"
import ModuleDetail from "../modules/ModuleDetail"
import PerkDetail from "../perks/PerkDetail"
import ContentDetailModal from "../../../ui/ContentDetailModal"
import AstralCoreMenu from "./AstralCoreMenu"
import StatTreeView from "./StatTreeView"
import ModuleIconOnly from "./ModuleIconOnly"
import { usePerkStore } from "../../../../db/store/PerkStore"

interface ConstellationViewProps {
  catalog: Catalog
  cores: AstralCore[]
  modules: Module[]
  onBack: () => void
  onPrevious: () => void
  onNext: () => void
}

type ViewMode = "modules" | "stats"

const TIERS = [1, 2, 3, 4, 5] as const

function ArrowIcon({ direction }: { direction: "left" | "right" }) {
  return (
    <svg
      width={28}
      height={28}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {direction === "left" ? (
        <polyline points="15 18 9 12 15 6" />
      ) : (
        <polyline points="9 18 15 12 9 6" />
      )}
    </svg>
  )
}

export default function ConstellationView({
  catalog,
  cores,
  modules,
  onBack,
  onPrevious,
  onNext,
}: ConstellationViewProps) {
  const [mode, setMode] = useState<ViewMode>("modules")
  const [openCore, setOpenCore] = useState<AstralCore | null>(null)
  const [selectedModule, setSelectedModule] = useState<Module | null>(null)
  const [selectedPerk, setSelectedPerk] = useState<Perk | null>(null)

  const color = catalog.color || "#7aa2f7"
  const isCentral = catalog.is_central === true

  // Modules grouped by tier (1..5)
  const modulesByTier = useMemo(() => {
    const map = new Map<number, Module[]>()
    for (const t of TIERS) map.set(t, [])
    for (const m of modules) {
      const list = map.get(m.tier)
      if (list) list.push(m)
      else map.get(1)!.push(m)
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.name.localeCompare(b.name))
    }
    return map
  }, [modules])

  const perkLoaded = usePerkStore((s) => s.loaded)
  const loadPerks = usePerkStore((s) => s.load)
  const perksByCore = usePerkStore((s) => s.byCore)

  const openCoreWithPerks = (core: AstralCore) => {
    if (!perkLoaded) loadPerks()
    setOpenCore(core)
  }

  return (
    <div className="constellation-view">
      {/* ── Toolbar ──────────────────────────── */}
      <div className="cv-toolbar">
        <button
          type="button"
          className="constellation-back-btn"
          onClick={onBack}
        >
          ← Todas las constelaciones
        </button>

        <div className="constellation-mode-toggle">
          <button
            type="button"
            className={mode === "modules" ? "is-active" : ""}
            onClick={() => setMode("modules")}
          >
            Módulos
          </button>
          <button
            type="button"
            className={mode === "stats" ? "is-active" : ""}
            onClick={() => setMode("stats")}
          >
            Stats
          </button>
        </div>
      </div>

      {/* ── Dome wrapper (contains title + body, dome arcs up) ── */}
      <div className="cv-dome-wrapper">
        <svg
          className="cv-dome"
          viewBox="0 0 1000 1000"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="cv-dome-gradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.28} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          {/* Filled bowl (arc at top, flat at bottom) */}
          <path
            d="M 0,1000 Q 500,0 1000,1000 Z"
            fill="url(#cv-dome-gradient)"
          />
          {/* Outline of the curve */}
          <path
            d="M 0,1000 Q 500,0 1000,1000"
            fill="none"
            stroke={color}
            strokeWidth={2}
            strokeOpacity={0.55}
          />
        </svg>

        {/* Title + arrows at the peak */}
        <header className="cv-header">
          {!isCentral && (
            <button
              type="button"
              className="cv-arrow cv-arrow--left"
              onClick={onPrevious}
              aria-label="Constelación anterior"
            >
              <ArrowIcon direction="left" />
            </button>
          )}

          <div className="cv-title">
            <h1 style={{ color }}>{catalog.name}</h1>
            {catalog.description && (
              <p className="cv-subtitle">{catalog.description}</p>
            )}
          </div>

          {!isCentral && (
            <button
              type="button"
              className="cv-arrow cv-arrow--right"
              onClick={onNext}
              aria-label="Siguiente constelación"
            >
              <ArrowIcon direction="right" />
            </button>
          )}
        </header>

        {/* Body inside the dome */}
        <div className="cv-body">
          {mode === "modules" ? (
            <section className="cv-modules-shop">
              {TIERS.map((tier) => {
                const list = modulesByTier.get(tier) ?? []
                if (list.length === 0) return null

                return (
                  <div key={tier} className="cv-tier">
                    <div className="cv-tier-header">
                      <TierDots tier={tier} size={9} />
                    </div>

                    <div className="cv-tier-icons">
                      {list.map((mod) => (
                        <ModuleIconOnly
                          key={mod.id}
                          module={mod}
                          onClick={() => setSelectedModule(mod)}
                          selected={selectedModule?.id === mod.id}
                        />
                      ))}
                    </div>

                    <svg
                      className="cv-tier-divider"
                      viewBox="0 0 900 8"
                      preserveAspectRatio="none"
                      aria-hidden="true"
                    >
                      <path
                        d="M 0,6 Q 450,0 900,6"
                        fill="none"
                        stroke={color}
                        strokeWidth={1.5}
                        strokeOpacity={0.35}
                      />
                    </svg>
                  </div>
                )
              })}
            </section>
          ) : (
            <StatTreeView cores={cores} />
          )}

          {/* Astral Cores — centered row */}
          {cores.length > 0 && (
            <section className="cv-cores">
              <div className="cv-cores-label">Astral Cores</div>
              <div className="cv-cores-list">
                {cores.map((core) => (
                  <button
                    key={core.id}
                    type="button"
                    className="astral-core-chip"
                    style={
                      {
                        "--core-color": color,
                      } as React.CSSProperties
                    }
                    onClick={() => openCoreWithPerks(core)}
                  >
                    <span className="astral-core-chip-icon">
                      {core.icon || "◆"}
                    </span>
                    <span className="astral-core-chip-name">
                      {core.name}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>

      {/* Modals */}
      {openCore && (
        <AstralCoreMenu
          core={openCore}
          perks={perksByCore[openCore.id] ?? []}
          onPerkClick={(perk) => {
            setOpenCore(null)
            setSelectedPerk(perk)
          }}
          onClose={() => setOpenCore(null)}
        />
      )}

      <ContentDetailModal
        item={selectedModule}
        DetailView={ModuleDetail}
        onClose={() => setSelectedModule(null)}
      />

      <ContentDetailModal
        item={selectedPerk}
        DetailView={PerkDetail}
        onClose={() => setSelectedPerk(null)}
      />
    </div>
  )
}