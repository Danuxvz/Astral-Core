import { useEffect, useMemo, useRef, useState } from "react"
import type { Perk } from "../../../types/Types"
import { fetchPerks, fetchUserPerks } from "../../../services/PerkService"
import { useCatalogStore } from "../../../db/store/CatalogStore"
import ModuleIcon from "../../ui/ModuleIcon"
import RichText from "../../ui/RichText"
import TierDots from "../../ui/TierDots"
import { BASE_ORIGIN_POINTS, MAX_DISADVANTAGE_POINTS, MAX_ORIGIN_POINTS, getAvailableOriginPoints, getDisadvantagePoints } from "../../../manager/originRules"
import "../../styles/OriginPerkSelector.scss"

const EMPTY_PERKS: Perk[] = []
type OriginTab = "origenes" | "desventajas"
type SortMode = "tier" | "name"

export interface OriginPerkSelection { originPerkIds: string[]; disadvantagePerkIds: string[] }

interface OriginPerkSelectorProps {
  value: OriginPerkSelection
  onChange: (selection: OriginPerkSelection) => void
  ownerId?: string | null
}

function normalizeCoreName(value: string | undefined): string {
  return (value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase()
}

function isDisadvantage(perk: Perk, coreNameById: Record<string, string>): boolean {
  return perk.perk_type === "Perk" && normalizeCoreName(coreNameById[perk.astral_core_id ?? ""]) === "desventaja"
}

function isOriginPerk(perk: Perk, coreNameById: Record<string, string>): boolean {
  return perk.perk_type === "Perk" && normalizeCoreName(coreNameById[perk.astral_core_id ?? ""]) === "origen"
}

function mergePerks(...lists: Perk[][]): Perk[] {
  return [...new Map(lists.flat().map((perk) => [perk.id, perk])).values()]
}

export default function OriginPerkSelector({ value, onChange, ownerId = null }: OriginPerkSelectorProps) {
  const selectedIds = useMemo(() => [...value.originPerkIds, ...value.disadvantagePerkIds], [value.originPerkIds, value.disadvantagePerkIds])
  const astralCoreById = useCatalogStore((state) => state.astralCoreById)
  const catalogLoaded = useCatalogStore((state) => state.loaded)
  const catalogLoading = useCatalogStore((state) => state.isLoading)
  const loadCatalogs = useCatalogStore((state) => state.loadCatalogs)
  const coreNameById = useMemo(() => Object.fromEntries(Object.values(astralCoreById).map((core) => [core.id, core.name])) as Record<string, string>, [astralCoreById])
  const hasOriginCore = Object.values(astralCoreById).some((core) => normalizeCoreName(core.name) === "origen")
  const forcedCoreRefresh = useRef(false)
  const [perks, setPerks] = useState<Perk[]>(EMPTY_PERKS)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [activeTab, setActiveTab] = useState<OriginTab>("origenes")
  const [search, setSearch] = useState("")
  const [tierFilter, setTierFilter] = useState("all")
  const [sortMode, setSortMode] = useState<SortMode>("tier")
  const [focusedPerkId, setFocusedPerkId] = useState<string | null>(null)

  useEffect(() => {
    if (!catalogLoaded && !catalogLoading) {
      void loadCatalogs()
      return
    }
    if (catalogLoaded && !catalogLoading && !hasOriginCore && !forcedCoreRefresh.current) {
      forcedCoreRefresh.current = true
      void loadCatalogs(true)
    }
  }, [catalogLoaded, catalogLoading, hasOriginCore, loadCatalogs])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setLoadError(null)
    void Promise.allSettled([fetchPerks(), ownerId ? fetchUserPerks(ownerId) : Promise.resolve([])]).then((results) => {
      if (cancelled) return
      const publicRows = results[0].status === "fulfilled" ? results[0].value : []
      const userRows = results[1].status === "fulfilled" ? results[1].value : []
      setPerks(mergePerks(publicRows, userRows))
      if (results.every((result) => result.status === "rejected")) setLoadError("Could not load Origen perks. Try again later.")
      else if (results.some((result) => result.status === "rejected")) setLoadError("Some personal perks could not be loaded. Public perks are still available.")
    }).finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [ownerId])

  const originPerks = useMemo(() => perks.filter((perk) => isOriginPerk(perk, coreNameById)), [perks, coreNameById])
  const disadvantagePerks = useMemo(() => perks.filter((perk) => isDisadvantage(perk, coreNameById)), [perks, coreNameById])
  const allSelectable = useMemo(() => [...originPerks, ...disadvantagePerks], [originPerks, disadvantagePerks])
  const perksById = useMemo(() => Object.fromEntries(allSelectable.map((perk) => [perk.id, perk])) as Record<string, Perk>, [allSelectable])
  const selectedPerks = useMemo(() => selectedIds.map((id) => perksById[id]).filter((perk): perk is Perk => Boolean(perk)), [selectedIds, perksById])
  const selectedOrigins = selectedPerks.filter((perk) => isOriginPerk(perk, coreNameById))
  const selectedDisadvantages = selectedPerks.filter((perk) => isDisadvantage(perk, coreNameById))
  const disadvantageTiers = selectedDisadvantages.map((perk) => perk.tier)
  const disadvantagePoints = getDisadvantagePoints(disadvantageTiers)
  const availablePoints = getAvailableOriginPoints(disadvantageTiers)
  const spentPoints = selectedOrigins.reduce((sum, perk) => sum + Math.max(0, Number(perk.tier) || 0), 0)
  const remainingPoints = availablePoints - spentPoints

  const visiblePerks = useMemo(() => {
    const source = activeTab === "origenes" ? originPerks : disadvantagePerks
    const query = search.trim().toLocaleLowerCase()
    return source.filter((perk) => {
      const matchesSearch = !query || perk.name.toLocaleLowerCase().includes(query) || perk.description.toLocaleLowerCase().includes(query) || (perk.tags ?? []).some((tag) => tag.toLocaleLowerCase().includes(query))
      const matchesTier = tierFilter === "all" || String(perk.tier) === tierFilter
      return matchesSearch && matchesTier
    }).sort((a, b) => sortMode === "tier" ? a.tier - b.tier || a.name.localeCompare(b.name) : a.name.localeCompare(b.name))
  }, [activeTab, originPerks, disadvantagePerks, search, tierFilter, sortMode])

  const focusedPerk = perksById[focusedPerkId ?? ""] ?? visiblePerks[0] ?? selectedPerks[0] ?? null
  const tiers = [...new Set((activeTab === "origenes" ? originPerks : disadvantagePerks).map((perk) => perk.tier))].sort((a, b) => a - b)

  const togglePerk = (perk: Perk) => {
    const isDisadvantagePerk = isDisadvantage(perk, coreNameById)
    const current = isDisadvantagePerk ? value.disadvantagePerkIds : value.originPerkIds
    const next = current.includes(perk.id) ? current.filter((id) => id !== perk.id) : [...current, perk.id]
    if (!current.includes(perk.id) && isDisadvantagePerk && disadvantagePoints + Math.max(0, Number(perk.tier) || 0) > MAX_DISADVANTAGE_POINTS) return
    if (!current.includes(perk.id) && !isDisadvantagePerk && Number(perk.tier) > remainingPoints) return
    onChange(isDisadvantagePerk
      ? { ...value, disadvantagePerkIds: next }
      : { ...value, originPerkIds: next })
  }

  const showPerk = (perk: Perk) => {
    setActiveTab(isDisadvantage(perk, coreNameById) ? "desventajas" : "origenes")
    setFocusedPerkId(perk.id)
  }

  return (
    <section className="origin-perk-selector" aria-label="Choose Origen perks and Desventajas">
      <header className="origin-perk-points">
        <div>
          <span className="origin-perk-eyebrow">ORIGEN</span>
          <strong>Available points</strong>
        </div>
        <div className="origin-perk-points-value" aria-label={`${remainingPoints} points available`}>
          <TierDots tier={Math.max(0, Math.min(MAX_ORIGIN_POINTS, remainingPoints))} max={MAX_ORIGIN_POINTS} size={9} />
          <b>{remainingPoints}</b>
        </div>
        <div className="origin-perk-points-breakdown">
          <span>{BASE_ORIGIN_POINTS} base</span><span>+ {disadvantagePoints} Desventaja (max {MAX_DISADVANTAGE_POINTS})</span><span>− {spentPoints} Origen (max {MAX_ORIGIN_POINTS})</span>
        </div>
      </header>

      <div className="origin-perk-picker-layout">
        <div className="origin-perk-list-panel">
          <div className="origin-perk-tabs" role="tablist" aria-label="Origen perk type">
            <button type="button" role="tab" aria-selected={activeTab === "origenes"} className={activeTab === "origenes" ? "is-active" : ""} onClick={() => { setActiveTab("origenes"); setFocusedPerkId(null) }}>Orígenes</button>
            <button type="button" role="tab" aria-selected={activeTab === "desventajas"} className={activeTab === "desventajas" ? "is-active is-disadvantage" : "is-disadvantage"} onClick={() => { setActiveTab("desventajas"); setFocusedPerkId(null) }}>Desventajas</button>
          </div>
          <div className="origin-perk-toolbar">
            <input value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault() }} placeholder="Search…" aria-label="Search Origen perks" />
            <select value={tierFilter} onChange={(event) => setTierFilter(event.target.value)} aria-label="Filter by tier">
              <option value="all">All tiers</option>
              {tiers.map((tier) => <option key={tier} value={String(tier)}>Tier {tier}</option>)}
            </select>
            <select value={sortMode} onChange={(event) => setSortMode(event.target.value as SortMode)} aria-label="Sort perks">
              <option value="tier">Tier</option><option value="name">Name</option>
            </select>
          </div>
          {loadError && <p className="origin-perk-error" role="status">{loadError}</p>}
          {catalogLoaded && !catalogLoading && !hasOriginCore && activeTab === "origenes" && <p className="origin-perk-error" role="status">The Origen Astral Core is missing. Run <code>supabase/sql/ensure-origen-astral-core.sql</code> in the Supabase SQL Editor, then reopen this selector.</p>}
          {loading ? <p className="origin-perk-empty">Loading Origen perks…</p> : visiblePerks.length === 0 ? <p className="origin-perk-empty">No {activeTab === "origenes" ? "Origen perks" : "Desventajas"} found.</p> : (
            <div className="origin-perk-card-list">
              {visiblePerks.map((perk) => {
                const selected = selectedIds.includes(perk.id)
                const isDisadvantagePerk = isDisadvantage(perk, coreNameById)
                const unaffordable = !selected && (isDisadvantagePerk
                  ? disadvantagePoints + Math.max(0, Number(perk.tier) || 0) > MAX_DISADVANTAGE_POINTS
                  : Number(perk.tier) > remainingPoints)
                return <button type="button" key={perk.id} className={`origin-perk-choice${selected ? " is-selected" : ""}${isDisadvantagePerk ? " is-disadvantage" : ""}${unaffordable ? " is-unaffordable" : ""}${focusedPerk?.id === perk.id ? " is-focused" : ""}`} onClick={() => { setFocusedPerkId(perk.id); if (!unaffordable) togglePerk(perk) }}>
                  {perk.icon && <ModuleIcon icon={perk.icon} alt="" size={24} />}
                  <span className="origin-perk-choice-name">{perk.name}</span>
                  <TierDots tier={perk.tier} size={7} />
                  <span className="origin-perk-choice-action">{selected ? "✓" : unaffordable ? "Max" : "+"}</span>
                </button>
              })}
            </div>
          )}
        </div>

        <aside className="origin-perk-detail-panel">
          {focusedPerk ? <>
            <div className="origin-perk-detail-heading">
              {focusedPerk.icon && <ModuleIcon icon={focusedPerk.icon} alt="" size={38} />}
              <div><h4>{focusedPerk.name}</h4><TierDots tier={focusedPerk.tier} size={8} /></div>
            </div>
            <span className={`origin-perk-detail-type${isDisadvantage(focusedPerk, coreNameById) ? " is-disadvantage" : ""}`}>{isDisadvantage(focusedPerk, coreNameById) ? "Desventaja" : "Origen"}</span>
            <div className="origin-perk-detail-description"><RichText text={focusedPerk.description} /></div>
            <button
              type="button"
              className={`origin-perk-detail-toggle${isDisadvantage(focusedPerk, coreNameById) ? " is-disadvantage" : ""}`}
              onClick={() => togglePerk(focusedPerk)}
              disabled={!selectedIds.includes(focusedPerk.id) && (isDisadvantage(focusedPerk, coreNameById)
                ? disadvantagePoints + Math.max(0, Number(focusedPerk.tier) || 0) > MAX_DISADVANTAGE_POINTS
                : Number(focusedPerk.tier) > remainingPoints)}
            >
              {selectedIds.includes(focusedPerk.id) ? "Remove selection" : isDisadvantage(focusedPerk, coreNameById) ? `Choose · +${focusedPerk.tier} points` : `Choose · ${focusedPerk.tier} points`}
            </button>
          </> : <p className="origin-perk-empty">Select an Origen or Desventaja to see what it does.</p>}
        </aside>
      </div>

      <div className="origin-perk-selected-section">
        <div className="origin-perk-selected-heading"><h4>Selected Orígenes and Desventajas</h4><span>{selectedPerks.length}</span></div>
        {selectedPerks.length === 0 ? <p className="origin-perk-empty">No Orígenes or Desventajas selected. The base point will remain unused.</p> : (
          <div className="origin-perk-selected-grid">
            {selectedPerks.map((perk) => <button type="button" key={perk.id} className={`origin-perk-selected-card${isDisadvantage(perk, coreNameById) ? " is-disadvantage" : ""}`} onClick={() => showPerk(perk)}>
              <span>{perk.name}</span><TierDots tier={perk.tier} size={7} /><small>{isDisadvantage(perk, coreNameById) ? `+${perk.tier} pts` : `−${perk.tier} pts`}</small>
            </button>)}
          </div>
        )}
      </div>
    </section>
  )
}
