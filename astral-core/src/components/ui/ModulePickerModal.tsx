import { useEffect, useMemo, useState } from "react"
import { createPortal } from "react-dom"
import type { FilterValue, Module, Catalog } from "../../types/Types"
import { useModuleStore } from "../../db/store/ModuleStore"
import { useCatalogStore } from "../../db/store/CatalogStore"
import SearchBar from "./SearchBar"
import FilterPanel from "./FilterPanel"
import CatalogModuleIcon from "./CatalogModuleIcon"
import HoverPopup from "./HoverPopup"
import RichText from "./RichText"
import TierDots from "./TierDots"
import { modulesConfig } from "../pages/Catalog/modules/modulesConfig"
import "../styles/ModulePickerModal.scss"

export type ModulePickerSortMode = "type" | "catalog" | "alpha"

interface ModulePickerModalProps {
  onPick: (module: Module) => void
  onClose: () => void
  /** Existing selections are highlighted without changing the normal Skill Studio picker. */
  selectedIds?: string[]
  /** Optional tier-preserving sort override. The default matches Skill Studio. */
  sortMode?: ModulePickerSortMode
  /** Explicit source catalog; omitted in general pickers to prefer normal constellations. */
  catalogContext?: Catalog | null
  /** Optional restricted module list, used by character-owned perk slots or rich-text editors. */
  availableModules?: Module[]
  /** Extra catalogue modules that can be revealed as locked, dimmed choices. */
  additionalModules?: Module[]
  /** Identifies which modules in the merged list are actually owned. */
  ownedModuleIds?: string[]
  /** Adds an opt-in toggle for showing unowned modules. Off by default. */
  showUnownedToggle?: boolean
}

function ModulePreview({ module, catalogContext }: { module: Module; catalogContext?: Catalog | null }) {
  return (
    <div className="module-picker-preview">
      <div className="module-picker-preview-header">
        <CatalogModuleIcon module={module} alt="" size={22} catalogContext={catalogContext} />
        <span className="module-picker-preview-name">{module.name}</span>
        <TierDots tier={module.tier} size={7} />
      </div>
      {module.description && (
        <div className="module-picker-preview-desc">
          <RichText text={module.description} />
        </div>
      )}
    </div>
  )
}

function moduleSearchMatch(m: Module, q: string): boolean {
  return (
    m.name.toLowerCase().includes(q) ||
    m.description.toLowerCase().includes(q)
  )
}

export default function ModulePickerModal({
  onPick,
  onClose,
  selectedIds = [],
  sortMode = "catalog",
  catalogContext,
  availableModules,
  additionalModules = [],
  ownedModuleIds,
  showUnownedToggle = false,
}: ModulePickerModalProps) {
  const modules = useModuleStore((s) => s.modules)
  const loadModules = useModuleStore((s) => s.load)
  const moduleToCatalogs = useCatalogStore((s) => s.moduleToCatalogs)
  const loadCatalogs = useCatalogStore((s) => s.loadCatalogs)

  const [search, setSearch] = useState("")
  const [activeFilters, setActiveFilters] = useState<
    Record<string, FilterValue[]>
  >({})
  const [showUnowned, setShowUnowned] = useState(false)
  const ownedSet = useMemo(() => new Set(ownedModuleIds ?? []), [ownedModuleIds])
  const ownedOnlyModules = availableModules ?? modules
  const pickerModules = useMemo(() => {
    if (!showUnownedToggle || !showUnowned) return ownedOnlyModules
    return [...new Map([...ownedOnlyModules, ...additionalModules].map((module) => [module.id, module])).values()]
  }, [showUnownedToggle, showUnowned, ownedOnlyModules, additionalModules])

  useEffect(() => {
    loadModules()
    loadCatalogs()
  }, [loadModules, loadCatalogs])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  const handleToggleFilter = (key: string, value: FilterValue) => {
    setActiveFilters((prev) => {
      const current = prev[key] ?? []
      const exists = current.includes(value)
      const next = exists
        ? current.filter((v) => v !== value)
        : [...current, value]
      return { ...prev, [key]: next }
    })
  }

  const groupedByTier = useMemo(() => {
    const q = search.trim().toLowerCase()
    const filtered = pickerModules.filter((m) => {
      if (q && !moduleSearchMatch(m, q)) return false
      for (const filter of modulesConfig.filters) {
        const values = activeFilters[filter.key]
        if (values && values.length > 0) {
          if (!filter.match(m, values, moduleToCatalogs as Record<string, Catalog[]>))
            return false
        }
      }
      return true
    })

    const byTier = new Map<number, Module[]>()
    for (const m of filtered) {
      if (!byTier.has(m.tier)) byTier.set(m.tier, [])
      byTier.get(m.tier)!.push(m)
    }

    const typeOrder: Record<string, number> = { effect: 0, range: 1, special: 2 }
    const catalogName = (module: Module) =>
      moduleToCatalogs[module.id]?.[0]?.name ?? "\uffff"

    // Tiers are always the primary grouping. The default catalog ordering
    // intentionally matches Skill Studio's existing picker behavior.
    const sorted: [number, Module[]][] = []
    for (const [tier, list] of [...byTier.entries()].sort((a, b) => a[0] - b[0])) {
      const sortedList = [...list].sort((a, b) => {
        if (sortMode === "alpha") return a.name.localeCompare(b.name)
        const byType = (typeOrder[a.module_type] ?? 9) - (typeOrder[b.module_type] ?? 9)
        const byCatalog = catalogName(a).localeCompare(catalogName(b))
        if (sortMode === "type") return byType || byCatalog || a.name.localeCompare(b.name)
        return byCatalog || a.name.localeCompare(b.name)
      })
      sorted.push([tier, sortedList])
    }
    return sorted
  }, [pickerModules, search, activeFilters, moduleToCatalogs, sortMode])

  return createPortal(
    <div className="module-picker-backdrop" onClick={onClose}>
      <div
        className="module-picker-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="module-picker-header">
          <h3>Seleccionar módulo</h3>
          <button
            type="button"
            className="module-picker-close"
            onClick={onClose}
            aria-label="Cerrar"
          >
            ×
          </button>
        </header>

        <SearchBar
          value={search}
          onChange={setSearch}
          placeholder="Buscar módulos…"
        />

        {showUnownedToggle && (
          <label className="module-picker-unowned-toggle">
            <input type="checkbox" checked={showUnowned} onChange={(event) => setShowUnowned(event.target.checked)} />
            <span>Show unowned modules</span>
          </label>
        )}

        <FilterPanel
          filters={modulesConfig.filters}
          items={pickerModules}
          active={activeFilters}
          onToggle={handleToggleFilter}
          onClear={() => setActiveFilters({})}
          context={moduleToCatalogs as Record<string, Catalog[]>}
        />

        <div className="module-picker-list">
          {groupedByTier.length === 0 ? (
            <div className="module-picker-empty">Sin resultados.</div>
          ) : (
            groupedByTier.map(([tier, list]) => (
              <section key={tier} className="module-picker-tier">
                <div className="module-picker-tier-label">Tier {tier}</div>
                <div className="module-picker-grid">
                  {list.map((m) => {
                    const selected = selectedIds.includes(m.id)
                    const isOwned = ownedModuleIds ? ownedSet.has(m.id) : true
                    return (
                      <HoverPopup
                        key={m.id}
                        content={<ModulePreview module={m} catalogContext={catalogContext} />}
                        maxWidth={320}
                      >
                        <button
                          type="button"
                          className={`module-picker-cell${selected ? " is-selected" : ""}${!isOwned ? " is-unowned" : ""}`}
                          onClick={() => { if (isOwned) onPick(m) }}
                          disabled={!isOwned}
                          aria-label={isOwned ? m.name : `${m.name}, not owned`}
                          aria-pressed={selected}
                          title={!isOwned ? `${m.name} · Not in Self Core` : selected ? `${m.name} · Ya seleccionado` : m.name}
                        >
                          <CatalogModuleIcon module={m} alt="" size={28} catalogContext={catalogContext} />
                          {selected && <span className="module-picker-selected-mark" aria-hidden="true">✓</span>}
                        </button>
                      </HoverPopup>
                    )
                  })}
                </div>
              </section>
            ))
          )}
        </div>
      </div>
    </div>,
    document.body
  )
}
