import { useEffect, useMemo, useState } from "react"
import { createPortal } from "react-dom"
import type { FilterValue, Module, Catalog, SortOption } from "../../types/Types"
import { useModuleStore } from "../../db/store/ModuleStore"
import { useCatalogStore } from "../../db/store/CatalogStore"
import SearchBar from "./SearchBar"
import FilterPanel from "./FilterPanel"
import SortToggle from "./SortToggle"
import CatalogModuleIcon from "./CatalogModuleIcon"
import HoverPopup from "./HoverPopup"
import RichText from "./RichText"
import ModuleTagList from "./ModuleTagList"
import TierDots from "./TierDots"
import { modulesConfig } from "../pages/Catalog/modules/modulesConfig"
import "../styles/ModulePickerModal.scss"
import "../styles/ModulePickerModalOverrides.scss"

export type ModulePickerSortMode = "type" | "catalog" | "alpha"
interface ModulePickerModalProps {
  onPick: (module: Module) => void
  onClose: () => void
  selectedIds?: string[]
  sortMode?: ModulePickerSortMode
  catalogContext?: Catalog | null
  availableModules?: Module[]
  additionalModules?: Module[]
  ownedModuleIds?: string[]
  showUnownedToggle?: boolean
  /** Item components are generic properties and must never inherit constellation tint. */
  colorlessIcons?: boolean
}

const SORT_MODES: SortOption<Module, Record<string, Catalog[]>>[] = [
  { key: "type", label: "Type" },
  { key: "catalog", label: "Constellation" },
  { key: "alpha", label: "A–Z" },
]

function ModulePreview({ module, catalogContext, colorlessIcons }: { module: Module; catalogContext?: Catalog | null; colorlessIcons: boolean }) {
  return (
    <div className="module-picker-preview">
      <div className="module-picker-preview-header">
        <CatalogModuleIcon module={module} alt="" size={22} catalogContext={catalogContext} colorless={colorlessIcons} />
        <span className="module-picker-preview-name">{module.name}</span>
        <TierDots tier={module.tier} size={7} />
      </div>
      {module.description && <div className="module-picker-preview-desc"><RichText text={module.description} /></div>}
      <ModuleTagList module={module} className="module-picker-preview-tags" />
    </div>
  )
}

export default function ModulePickerModal({
  onPick, onClose, selectedIds = [], sortMode = "catalog", catalogContext, availableModules,
  additionalModules = [], ownedModuleIds, showUnownedToggle = false, colorlessIcons = false,
}: ModulePickerModalProps) {
  const modules = useModuleStore((state) => state.modules)
  const loadModules = useModuleStore((state) => state.load)
  const moduleToCatalogs = useCatalogStore((state) => state.moduleToCatalogs)
  const loadCatalogs = useCatalogStore((state) => state.loadCatalogs)
  const [search, setSearch] = useState("")
  const [activeFilters, setActiveFilters] = useState<Record<string, FilterValue[]>>({})
  const [showUnowned, setShowUnowned] = useState(false)
  const [currentSort, setCurrentSort] = useState<ModulePickerSortMode>(sortMode)
  const ownedSet = useMemo(() => new Set(ownedModuleIds ?? []), [ownedModuleIds])
  const ownedOnlyModules = availableModules ?? modules
  const pickerModules = useMemo(() => {
    if (!showUnownedToggle || !showUnowned) return ownedOnlyModules
    return [...new Map([...ownedOnlyModules, ...additionalModules].map((module) => [module.id, module])).values()]
  }, [showUnownedToggle, showUnowned, ownedOnlyModules, additionalModules])

  useEffect(() => { void loadModules(); void loadCatalogs() }, [loadModules, loadCatalogs])
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose() }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  const handleToggleFilter = (key: string, value: FilterValue) => {
    setActiveFilters((previous) => {
      const current = previous[key] ?? []
      const next = current.includes(value) ? current.filter((entry) => entry !== value) : [...current, value]
      return { ...previous, [key]: next }
    })
  }

  const groupedByTier = useMemo(() => {
    const query = search.trim().toLowerCase()
    const filtered = pickerModules.filter((module) => {
      if (query && !modulesConfig.searchMatch(module, query)) return false
      return modulesConfig.filters.every((filter) => {
        const values = activeFilters[filter.key]
        return !values?.length || filter.match(module, values, moduleToCatalogs as Record<string, Catalog[]>)
      })
    })
    const byTier = new Map<number, Module[]>()
    for (const module of filtered) {
      const bucket = byTier.get(module.tier) ?? []
      bucket.push(module)
      byTier.set(module.tier, bucket)
    }
    const typeOrder: Record<string, number> = { effect: 0, range: 1, special: 2 }
    const catalogName = (module: Module) => moduleToCatalogs[module.id]?.[0]?.name ?? "\uffff"
    return [...byTier.entries()].sort((a, b) => a[0] - b[0]).map(([tier, list]) => {
      const sorted = [...list].sort((a, b) => {
        if (currentSort === "alpha") return a.name.localeCompare(b.name)
        const type = (typeOrder[a.module_type] ?? 9) - (typeOrder[b.module_type] ?? 9)
        const catalog = catalogName(a).localeCompare(catalogName(b))
        return currentSort === "type" ? type || catalog || a.name.localeCompare(b.name) : catalog || type || a.name.localeCompare(b.name)
      })
      return [tier, sorted] as [number, Module[]]
    })
  }, [pickerModules, search, activeFilters, moduleToCatalogs, currentSort])

  return createPortal(
    <div className="module-picker-backdrop" onClick={onClose}>
      <div className="module-picker-modal" onClick={(event) => event.stopPropagation()}>
        <header className="module-picker-header">
          <h3>Select module</h3>
          <button type="button" className="module-picker-close" onClick={onClose} aria-label="Close">×</button>
        </header>
        <SearchBar
          value={search}
          onChange={setSearch}
          placeholder="Search modules…"
          trailing={<SortToggle modes={SORT_MODES} currentKey={currentSort} onChange={(key) => setCurrentSort(key as ModulePickerSortMode)} />}
        />
        {showUnownedToggle && (
          <label className="module-picker-unowned-toggle">
            <input type="checkbox" checked={showUnowned} onChange={(event) => setShowUnowned(event.target.checked)} />
            <span>Show unowned modules</span>
          </label>
        )}
        <FilterPanel filters={modulesConfig.filters} items={pickerModules} active={activeFilters} onToggle={handleToggleFilter} onClear={() => setActiveFilters({})} context={moduleToCatalogs as Record<string, Catalog[]>} />
        <div className="module-picker-list">
          {groupedByTier.length === 0 ? <div className="module-picker-empty">No matching modules.</div> : groupedByTier.map(([tier, list]) => (
            <section key={tier} className="module-picker-tier">
              <div className="module-picker-tier-label" aria-label={`Tier ${tier}`}><TierDots tier={tier} size={7} /></div>
              <div className="module-picker-grid">
                {list.map((module) => {
                  const selected = selectedIds.includes(module.id)
                  const isOwned = ownedModuleIds ? ownedSet.has(module.id) : true
                  return (
                    <HoverPopup key={module.id} content={<ModulePreview module={module} catalogContext={catalogContext} colorlessIcons={colorlessIcons} />} maxWidth={320}>
                      <button
                        type="button"
                        className={`module-picker-cell${selected ? " is-selected" : ""}${!isOwned ? " is-unowned" : ""}`}
                        onClick={() => { if (isOwned) { onPick(module); onClose() } }}
                        disabled={!isOwned}
                        aria-label={isOwned ? module.name : `${module.name}, not owned`}
                        aria-pressed={selected}
                        title={!isOwned ? `${module.name} · Not in Self Core` : selected ? `${module.name} · Selected` : module.name}
                      >
                        <CatalogModuleIcon module={module} alt="" size={28} catalogContext={catalogContext} colorless={colorlessIcons} />
                      </button>
                    </HoverPopup>
                  )
                })}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  )
}
