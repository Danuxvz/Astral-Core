import { useEffect, useMemo, useState } from "react"
import { createPortal } from "react-dom"
import type { FilterValue, Module, Catalog } from "../../types/Types"
import { useModuleStore } from "../../db/store/ModuleStore"
import { useCatalogStore } from "../../db/store/CatalogStore"
import SearchBar from "./SearchBar"
import FilterPanel from "./FilterPanel"
import ModuleIcon from "./ModuleIcon"
import HoverPopup from "./HoverPopup"
import RichText from "./RichText"
import Tag from "./Tag"
import TierDots from "./TierDots"
import { modulesConfig } from "../pages/Catalog/modules/modulesConfig"
import "../styles/ModulePickerModal.scss"

interface ModulePickerModalProps {
  onPick: (module: Module) => void
  onClose: () => void
}

function ModulePreview({ module }: { module: Module }) {
  return (
    <div className="module-picker-preview">
      <div className="module-picker-preview-header">
        <ModuleIcon icon={module.icon} alt="" size={22} />
        <span className="module-picker-preview-name">{module.name}</span>
        <TierDots tier={module.tier} size={7} />
      </div>
      {module.description && (
        <div className="module-picker-preview-desc">
          <RichText text={module.description} />
        </div>
      )}
      {module.tags && module.tags.length > 0 && (
        <div className="module-picker-preview-tags">
          {module.tags.map((slug) => (
            <Tag key={slug} slug={slug} />
          ))}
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

    // Sort modules within tier by first constellation name, then name
    const sorted: [number, Module[]][] = []
    for (const [tier, list] of [...byTier.entries()].sort((a, b) => a[0] - b[0])) {
      const sortedList = [...list].sort((a, b) => {
        const aCats = moduleToCatalogs[a.id] ?? []
        const bCats = moduleToCatalogs[b.id] ?? []
        const aName = aCats[0]?.name ?? "\uffff"
        const bName = bCats[0]?.name ?? "\uffff"
        const byConst = aName.localeCompare(bName)
        if (byConst !== 0) return byConst
        return a.name.localeCompare(b.name)
      })
      sorted.push([tier, sortedList])
    }
    return sorted
  }, [modules, search, activeFilters, moduleToCatalogs])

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
                  {list.map((m) => (
                    <HoverPopup
                      key={m.id}
                      content={<ModulePreview module={m} />}
                      maxWidth={320}
                    >
                      <button
                        type="button"
                        className="module-picker-cell"
                        onClick={() => onPick(m)}
                        aria-label={m.name}
                      >
                        <ModuleIcon icon={m.icon} alt="" size={28} />
                      </button>
                    </HoverPopup>
                  ))}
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