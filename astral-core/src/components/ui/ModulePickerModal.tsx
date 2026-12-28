import { useEffect, useMemo, useState } from "react"
import { createPortal } from "react-dom"
import type { FilterValue, Module, Catalog, SortOption, ModuleVariantType } from "../../types/Types"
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
import "../styles/ModulePickerCatalogSelector.scss"

export type ModulePickerSortMode = "type" | "catalog" | "alpha"
type ModuleVariantFilter = ModuleVariantType | "all"
const ALL_CATALOG_SOURCES = "__all_module_sources__"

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
  colorlessIcons?: boolean
  /** Restricts the modal to a distinct module variant family. */
  variantTypeFilter?: ModuleVariantFilter
  /** Show a source-catalog selector; it defaults to All sources unless a default is supplied. */
  showCatalogSelector?: boolean
  defaultCatalogId?: string | null
  /** Optional exact source catalog filter (null means No Catalog). */
  catalogIdFilter?: string | null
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
      {module.description && <div className="module-picker-preview-desc"><RichText text={module.description} /> </div>}
      <ModuleTagList module={module} className="module-picker-preview-tags" />
    </div>
  )
}

export default function ModulePickerModal({
  onPick, onClose, selectedIds = [], sortMode = "catalog", catalogContext, availableModules,
  additionalModules = [], ownedModuleIds, showUnownedToggle = false, colorlessIcons = false,
  variantTypeFilter = "all", catalogIdFilter, showCatalogSelector = false, defaultCatalogId = null,
}: ModulePickerModalProps) {
  const modules = useModuleStore((state) => state.modules)
  const loadModules = useModuleStore((state) => state.load)
  const moduleToCatalogs = useCatalogStore((state) => state.moduleToCatalogs)
  const catalogs = useCatalogStore((state) => state.catalogs)
  const loadCatalogs = useCatalogStore((state) => state.loadCatalogs)
  const [search, setSearch] = useState("")
  const [activeFilters, setActiveFilters] = useState<Record<string, FilterValue[]>>({})
  const [showUnowned, setShowUnowned] = useState(false)
  const [currentSort, setCurrentSort] = useState<ModulePickerSortMode>(sortMode)
  const [selectedCatalogId, setSelectedCatalogId] = useState<string | null | typeof ALL_CATALOG_SOURCES>(
    defaultCatalogId === undefined ? ALL_CATALOG_SOURCES : defaultCatalogId,
  )
  const ownedSet = useMemo(() => new Set(ownedModuleIds ?? []), [ownedModuleIds])
  const ownedOnlyModules = availableModules ?? modules
  const pickerModules = useMemo(() => {
    const source = !showUnownedToggle || !showUnowned
      ? ownedOnlyModules
      : [...new Map([...ownedOnlyModules, ...additionalModules].map((module) => [module.id, module])).values()]
    return source.filter((module) => {
      if (showCatalogSelector && selectedCatalogId !== ALL_CATALOG_SOURCES) {
        if ((module.catalog_id ?? null) !== selectedCatalogId) return false
        const expectedVariant = selectedCatalogId === null
          ? "none"
          : catalogs.find((catalog) => catalog.id === selectedCatalogId)?.is_central === true
            ? "abyssal"
            : "catalog"
        if (module.variant_type !== expectedVariant) return false
      }
      if (variantTypeFilter !== "all" && (module.variant_type ?? "legacy") !== variantTypeFilter) return false
      if (!showCatalogSelector && catalogIdFilter !== undefined && (module.catalog_id ?? null) !== catalogIdFilter) return false
      return true
    })
  }, [showUnownedToggle, showUnowned, ownedOnlyModules, additionalModules, variantTypeFilter, catalogIdFilter, showCatalogSelector, selectedCatalogId, catalogs])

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
    const catalogName = (module: Module) => catalogs.find((catalog) => catalog.id === module.catalog_id)?.name ?? "No Catalog"
    return [...byTier.entries()].sort((a, b) => a[0] - b[0]).map(([tier, list]) => {
      const sorted = [...list].sort((a, b) => {
        if (currentSort === "alpha") return a.name.localeCompare(b.name)
        const type = (typeOrder[a.module_type] ?? 9) - (typeOrder[b.module_type] ?? 9)
        const catalog = catalogName(a).localeCompare(catalogName(b))
        return currentSort === "type" ? type || catalog || a.name.localeCompare(b.name) : catalog || type || a.name.localeCompare(b.name)
      })
      return [tier, sorted] as [number, Module[]]
    })
  }, [pickerModules, search, activeFilters, moduleToCatalogs, currentSort, catalogs])

  return createPortal(
    <div className="module-picker-backdrop" onClick={onClose}>
      <div className="module-picker-modal" onClick={(event) => event.stopPropagation()}>
        <header className="module-picker-header">
          <h3>Select module{showCatalogSelector ? ` · ${selectedCatalogId === ALL_CATALOG_SOURCES ? "All sources" : catalogs.find((catalog) => catalog.id === selectedCatalogId)?.name ?? "No Catalog"}` : variantTypeFilter === "none" ? " · No Catalog" : ""}</h3>
          <button type="button" className="module-picker-close" onClick={onClose} aria-label="Close">×</button>
        </header>
        {showCatalogSelector && <label className="module-picker-catalog-selector">
          <span>Source catalog</span>
          <select value={selectedCatalogId === ALL_CATALOG_SOURCES ? ALL_CATALOG_SOURCES : selectedCatalogId ?? ""} onChange={(event) => {
            const value = event.target.value
            setSelectedCatalogId(value === ALL_CATALOG_SOURCES ? ALL_CATALOG_SOURCES : value || null)
            setSearch("")
            setActiveFilters({})
          }}>
            <option value={ALL_CATALOG_SOURCES}>All sources</option>
            <option value="">No Catalog</option>
            {catalogs.map((catalog) => <option key={catalog.id} value={catalog.id}>{catalog.is_central ? "Abyssal · " : ""}{catalog.name}</option>)}
          </select>
        </label>}
        <SearchBar value={search} onChange={setSearch} placeholder="Search modules…" trailing={<SortToggle modes={SORT_MODES} currentKey={currentSort} onChange={(key) => setCurrentSort(key as ModulePickerSortMode)} />} />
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
                    <HoverPopup key={module.id} content={<ModulePreview module={module} catalogContext={catalogContext} colorlessIcons={colorlessIcons || variantTypeFilter === "none"} />} maxWidth={320}>
                      <button type="button" className={`module-picker-cell${selected ? " is-selected" : ""}${!isOwned ? " is-unowned" : ""}`} onClick={() => { if (isOwned) { onPick(module); onClose() } }} disabled={!isOwned} aria-label={isOwned ? module.name : `${module.name}, not owned`} aria-pressed={selected} title={!isOwned ? `${module.name} · Not in Self Core` : selected ? `${module.name} · Selected` : module.name}>
                        <CatalogModuleIcon module={module} alt="" size={28} catalogContext={catalogContext} colorless={colorlessIcons || variantTypeFilter === "none"} />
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
