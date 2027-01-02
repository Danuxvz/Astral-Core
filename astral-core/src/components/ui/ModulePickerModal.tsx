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
import InvocationNpcSummary from "./InvocationNpcSummary"
import TierDots from "./TierDots"
import { modulesConfig } from "../pages/Catalog/modules/modulesConfig"
import { resolveItemModuleVariant, resolveModuleVariant } from "../../services/moduleVariants"
import "../styles/ModulePickerModal.scss"
import "../styles/ModulePickerModalOverrides.scss"
import "../styles/CatalogVariantControls.scss"

export type ModulePickerSortMode = "core" | "type" | "catalog" | "alpha"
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
  /** Catalog IDs from which this character owns the module. Null denotes a generic item source. */
  ownedCatalogIdsByModule?: Record<string, (string | null)[]>
  /** Backwards-compatible item picker options: No Catalog is the item default. */
  showCatalogSelector?: boolean
  defaultCatalogId?: string | null
  catalogIdFilter?: string | null
  variantTypeFilter?: "none" | "catalog" | "abyssal" | "all" | "item-only"
  /** Select the Item overlay by default (used when creating an Item skill). */
  defaultItemVariant?: boolean
  /** Hide quick version shortcuts when versions are selected in the detail view. */
  hideAbyssalToggle?: boolean
  /** Displays the quantity available for each module without changing other picker behavior. */
  availabilityCountsByModule?: Record<string, number>
  /** Always select a module's configured origin constellation version. */
  fixedOriginVariant?: boolean
  /** Raise this picker above a parent modal when the picker is opened from it. */
  stackOnTop?: boolean
}

function isCentralCatalog(catalog: Catalog | null | undefined): boolean {
  return Boolean(catalog && (catalog.is_central || /abyss|abiss|abismo/i.test(catalog.name)))
}

const SORT_MODES: SortOption<Module, Record<string, Catalog[]>>[] = [
  { key: "core", label: "Tier" }, { key: "type", label: "Type" }, { key: "catalog", label: "Constellation" }, { key: "alpha", label: "A–Z" },
]

function ModulePreview({ module, catalog, baseOnly = false, itemOnly = false }: { module: Module; catalog?: Catalog | null; baseOnly?: boolean; itemOnly?: boolean }) {
  const effective = itemOnly ? resolveItemModuleVariant(module) : baseOnly ? module : resolveModuleVariant(module, catalog?.id ?? null)
  return <div className="module-picker-preview">
    <div className="module-picker-preview-header"><CatalogModuleIcon module={effective} alt="" size={22} catalogContext={itemOnly || baseOnly ? null : catalog} colorless={baseOnly || itemOnly} whiteTint={itemOnly} /><span className="module-picker-preview-name">{effective.name}</span><TierDots tier={effective.tier} size={7} /></div>
    {effective.description && <div className="module-picker-preview-desc"><RichText text={effective.description} /></div>}
    <ModuleTagList module={effective} className="module-picker-preview-tags" />
    {module.invocation_npc_id && <InvocationNpcSummary npcId={module.invocation_npc_id} />}
  </div>
}

export default function ModulePickerModal({
  onPick, onClose, selectedIds = [], sortMode = "catalog", catalogContext, availableModules,
  additionalModules = [], ownedModuleIds, showUnownedToggle = false, colorlessIcons = false,
  ownedCatalogIdsByModule, showCatalogSelector = false, defaultCatalogId = null,
  catalogIdFilter, variantTypeFilter = "all", defaultItemVariant = false,
  hideAbyssalToggle = false, availabilityCountsByModule, fixedOriginVariant = false, stackOnTop = false,
}: ModulePickerModalProps) {
  const modules = useModuleStore((state) => state.modules)
  const loadModules = useModuleStore((state) => state.load)
  const moduleToCatalogs = useCatalogStore((state) => state.moduleToCatalogs)
  const catalogs = useCatalogStore((state) => state.catalogs)
  const coresByCatalog = useCatalogStore((state) => state.coresByCatalog)
  const loadCatalogs = useCatalogStore((state) => state.loadCatalogs)
  const [search, setSearch] = useState("")
  const [activeFilters, setActiveFilters] = useState<Record<string, FilterValue[]>>({})
  const [showUnowned, setShowUnowned] = useState(false)
  const [currentSort, setCurrentSort] = useState<ModulePickerSortMode>(sortMode)
  const [abyssalMode, setAbyssalMode] = useState(false)
  const itemOnlyMode = variantTypeFilter === "item-only"
  const baseOnlyMode = !itemOnlyMode && (colorlessIcons || (showCatalogSelector && defaultCatalogId === null) || variantTypeFilter === "none")
  const ownedSet = useMemo(() => new Set(ownedModuleIds ?? []), [ownedModuleIds])
  const baseModules = availableModules ?? modules
  const pickerModules = useMemo(() => {
    if (!showUnownedToggle || !showUnowned) return baseModules
    return [...new Map([...baseModules, ...additionalModules].map((module) => [module.id, module])).values()]
  }, [showUnownedToggle, showUnowned, baseModules, additionalModules])
  const hasAbyssalOptions = useMemo(() => !fixedOriginVariant && pickerModules.some((module) => {
    const ownedIds = ownedCatalogIdsByModule?.[module.id]
    return catalogs.some((catalog) =>
      isCentralCatalog(catalog)
      && (catalog.modules ?? []).includes(module.id)
      && (catalogIdFilter === undefined || catalog.id === catalogIdFilter)
      && (!ownedCatalogIdsByModule || Boolean(ownedIds?.includes(catalog.id)))
    )
  }), [fixedOriginVariant, pickerModules, catalogs, ownedCatalogIdsByModule, catalogIdFilter])

  useEffect(() => { void loadModules(); void loadCatalogs() }, [loadModules, loadCatalogs])
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose() }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])

  const handleToggleFilter = (key: string, value: FilterValue) => setActiveFilters((previous) => {
    const current = previous[key] ?? []
    return { ...previous, [key]: current.includes(value) ? current.filter((entry) => entry !== value) : [...current, value] }
  })

  const groupedByTier = useMemo(() => {
    const query = search.trim().toLowerCase()
    const preferredCatalogId = (module: Module) => {
      if (fixedOriginVariant) return module.origin_catalog_id ?? null
      const memberships = catalogs.filter((catalog) => (catalog.modules ?? []).includes(module.id))
      const origin = memberships.find((catalog) => catalog.id === module.origin_catalog_id && !isCentralCatalog(catalog))
        ?? memberships.find((catalog) => !isCentralCatalog(catalog))
        ?? memberships.find((catalog) => isCentralCatalog(catalog))
      const abyssal = memberships.find((catalog) => isCentralCatalog(catalog))
      if (abyssalMode && memberships.length <= 2 && abyssal) return abyssal.id
      return origin?.id ?? module.origin_catalog_id ?? null
    }
    const version = (module: Module) => itemOnlyMode || defaultItemVariant
      ? resolveItemModuleVariant(module)
      : resolveModuleVariant(module, preferredCatalogId(module))
    const filtered = pickerModules.filter((module) => {
      const effective = version(module)
      if (query && !modulesConfig.searchMatch(effective, query)) return false
      return modulesConfig.filters.every((filter) => {
        const values = activeFilters[filter.key]
        return !values?.length || filter.match(effective, values, moduleToCatalogs as Record<string, Catalog[]>)
      })
    })
    const typeOrder: Record<string, number> = { effect: 0, range: 1, special: 2 }
    const catalogName = (module: Module) => moduleToCatalogs[module.id]?.find((catalog) => catalog.id === module.origin_catalog_id)?.name
      ?? moduleToCatalogs[module.id]?.find((catalog) => !catalog.is_central)?.name ?? "\uffff"
    const byTier = new Map<number, Module[]>()
    for (const module of filtered) {
      const tier = version(module).tier
      byTier.set(tier, [...(byTier.get(tier) ?? []), module])
    }
    return [...byTier.entries()].sort((a,b) => a[0]-b[0]).map(([tier, list]) => [tier, [...list].sort((a,b) => {
      const av = version(a), bv = version(b)
      if (currentSort === "alpha") return av.name.localeCompare(bv.name)
      const type = (typeOrder[av.module_type] ?? 9) - (typeOrder[bv.module_type] ?? 9)
      const cat = catalogName(a).localeCompare(catalogName(b))
      const coreName = (module: Module) => {
        const ids = (moduleToCatalogs[module.id] ?? []).map((catalog) => catalog.id)
        const names = ids.flatMap((id) => (coresByCatalog[id] ?? []).map((core) => core.name)).sort((x, y) => x.localeCompare(y))
        return names[0] ?? "\uffff"
      }
      if (currentSort === "core") return coreName(a).localeCompare(coreName(b)) || av.name.localeCompare(bv.name)
      return currentSort === "type" ? type || cat || av.name.localeCompare(bv.name) : cat || type || av.name.localeCompare(bv.name)
    })] as [number, Module[]])
  }, [pickerModules, search, activeFilters, moduleToCatalogs, currentSort, catalogs, coresByCatalog, abyssalMode, itemOnlyMode, defaultItemVariant, fixedOriginVariant])

  const sourceOptions = (module: Module): (Catalog | null)[] => {
    if (itemOnlyMode || baseOnlyMode) return [null]
    if (fixedOriginVariant) {
      const originId = module.origin_catalog_id ?? null
      return [originId ? catalogs.find((catalog) => catalog.id === originId) ?? null : null]
    }
    const memberships = catalogs.filter((catalog) => (catalog.modules ?? []).includes(module.id))
    const ownedIds = ownedCatalogIdsByModule?.[module.id]
    if (catalogIdFilter !== undefined && !memberships.some((catalog) => catalog.id === catalogIdFilter)) return []
    const sortSources = (options: Catalog[]) => [...options].sort((a, b) => {
      if (isCentralCatalog(a) !== isCentralCatalog(b)) return isCentralCatalog(a) ? 1 : -1
      if (a.id === module.origin_catalog_id) return -1
      if (b.id === module.origin_catalog_id) return 1
      return (a.alignment_position ?? Number.MAX_SAFE_INTEGER) - (b.alignment_position ?? Number.MAX_SAFE_INTEGER)
        || a.name.localeCompare(b.name)
    })
    if (ownedCatalogIdsByModule) {
      if (!ownedIds) return []
      const options = sortSources(memberships.filter((catalog) => ownedIds.includes(catalog.id))) as (Catalog | null)[]
      if (ownedIds.includes(null)) options.push(null)
      return options
    }
    return sortSources(memberships)
  }

  const selectModule = (module: Module, catalog: Catalog | null) => {
    if (itemOnlyMode || defaultItemVariant) {
      const effective = resolveItemModuleVariant(module)
      onPick({ ...effective, source_catalog_id: null, source_item_variant: true })
    } else {
      const selectedCatalogId = fixedOriginVariant ? module.origin_catalog_id ?? null : catalog?.id ?? null
      const effective = resolveModuleVariant(module, selectedCatalogId)
      onPick({ ...effective, source_catalog_id: selectedCatalogId, source_item_variant: false })
    }
    onClose()
  }

  return createPortal(<div className={`module-picker-backdrop${stackOnTop ? " is-stack-top" : ""}`} onClick={onClose}>
    <div className="module-picker-modal" onClick={(event) => event.stopPropagation()}>
      <header className="module-picker-header"><h3>Select module</h3><button type="button" className="module-picker-close" onClick={onClose} aria-label="Close">×</button></header>
      <SearchBar value={search} onChange={setSearch} placeholder="Search modules…" trailing={<SortToggle modes={SORT_MODES} currentKey={currentSort} onChange={(key) => setCurrentSort(key as ModulePickerSortMode)} />} />
      {showUnownedToggle && <label className="module-picker-unowned-toggle"><input type="checkbox" checked={showUnowned} onChange={(event) => setShowUnowned(event.target.checked)} /><span>Show unowned modules</span></label>}
      {hasAbyssalOptions && !hideAbyssalToggle && !baseOnlyMode && !itemOnlyMode && !defaultItemVariant && (
        <div className="module-picker-variant-toolbar">
          <span className="module-picker-variant-label">Variant</span>
          <button
            type="button"
            className={`module-picker-abyssal-toggle${abyssalMode ? " is-active" : ""}`}
            aria-pressed={abyssalMode}
            onClick={() => setAbyssalMode((active) => !active)}
          >
            <span className="module-picker-abyssal-indicator" aria-hidden="true" />
            Abyssal
          </button>
        </div>
      )}
      <FilterPanel filters={modulesConfig.filters} items={pickerModules} active={activeFilters} onToggle={handleToggleFilter} onClear={() => setActiveFilters({})} context={moduleToCatalogs as Record<string, Catalog[]>} />
      <div className="module-picker-list">
        {groupedByTier.length === 0 ? <div className="module-picker-empty">No matching modules.</div> : groupedByTier.map(([tier,list]) => <section key={tier} className="module-picker-tier">
          <div className="module-picker-tier-label" aria-label={`Tier ${tier}`}><TierDots tier={tier} size={7} /></div>
          <div className="module-picker-grid">{list.map((module) => {
            const selected = selectedIds.includes(module.id)
            const options = sourceOptions(module)
            const availableCount = availabilityCountsByModule?.[module.id]
            const hasAvailableSource = options.length > 0 || itemOnlyMode || defaultItemVariant
            const isOwned = (ownedModuleIds ? ownedSet.has(module.id) : true) && hasAvailableSource && (availableCount === undefined || availableCount > 0)
            const findOption = (catalogId: string | null | undefined): Catalog | null =>
              catalogId ? options.find((option) => option?.id === catalogId) ?? null : null
            const defaultOption: Catalog | null = fixedOriginVariant
              ? options[0] ?? null
              : findOption(module.origin_catalog_id && !isCentralCatalog(catalogs.find((catalog) => catalog.id === module.origin_catalog_id)) ? module.origin_catalog_id : null)
                ?? options.find((option) => Boolean(option && !isCentralCatalog(option)))
                ?? findOption(defaultCatalogId)
                ?? findOption(catalogContext?.id)
                ?? options.find((option) => isCentralCatalog(option))
                ?? options[0]
                ?? null
            const abyssalOption = options.find((option) => isCentralCatalog(option)) ?? null
            const quickOption = abyssalMode && abyssalOption
              ? abyssalOption
              : defaultOption
            return <div className={`module-picker-entry${availabilityCountsByModule ? " has-availability" : ""}`} key={module.id}>
              <HoverPopup content={<ModulePreview module={module} catalog={quickOption} baseOnly={baseOnlyMode} itemOnly={itemOnlyMode || defaultItemVariant} />} maxWidth={320}>
                <button type="button" className={`module-picker-cell${selected ? " is-selected" : ""}${!isOwned ? " is-unowned" : ""}`} onClick={() => {
                  if (isOwned) selectModule(module, quickOption)
                }} disabled={!isOwned} aria-label={isOwned ? module.name : `${module.name}, not owned`} aria-pressed={selected} title={module.name}>
                  <CatalogModuleIcon
                    module={itemOnlyMode || defaultItemVariant ? resolveItemModuleVariant(module) : module}
                    alt=""
                    size={28}
                    catalogContext={itemOnlyMode || defaultItemVariant ? null : quickOption}
                    colorless={baseOnlyMode || itemOnlyMode || defaultItemVariant}
                    whiteTint={itemOnlyMode || defaultItemVariant}
                  />
                </button>
              </HoverPopup>
              {availabilityCountsByModule && <small className="module-picker-availability-count">x {Math.max(0, availableCount ?? 0)}</small>}
            </div>
          })}</div>
        </section>)}
      </div>
    </div>
  </div>, document.body)
}
