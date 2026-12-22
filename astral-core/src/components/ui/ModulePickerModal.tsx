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
import ModuleTagList from "./ModuleTagList"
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
      <ModuleTagList module={module} className="module-picker-preview-tags" />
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
}: ModulePickerModalProps) {
  const modules = useModuleStore((s) => s.modules)
  const loadModules = useModuleStore((s) => s.load)
  const moduleToCatalogs = useCatalogStore((s) => s.moduleToCatalogs)
  const loadCatalogs = useCatalogStore((s) => s.loadCatalogs)

  const [search, setSearch] = useState("")
  const [activeFilters, setActiveFilters] = useState<
    Record<string, FilterValue[]>
  >({})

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
    const filtered = modules.filter((m) => {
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
  }, [modules, search, activeFilters, moduleToCatalogs, sortMode])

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

        <FilterPanel
          filters={modulesConfig.filters}
          items={modules}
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
                    return (
                      <HoverPopup
                        key={m.id}
                        content={<ModulePreview module={m} catalogContext={catalogContext} />}
                        maxWidth={320}
                      >
                        <button
                          type="button"
                          className={`module-picker-cell${selected ? " is-selected" : ""}`}
                          onClick={() => onPick(m)}
                          aria-label={m.name}
                          aria-pressed={selected}
                          title={selected ? `${m.name} · Ya seleccionado` : m.name}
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
