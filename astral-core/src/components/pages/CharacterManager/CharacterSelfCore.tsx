import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { runSync } from "../../../db/sync/SyncManager"
import { useCatalogStore } from "../../../db/store/CatalogStore"
import { useModuleStore } from "../../../db/store/ModuleStore"
import { usePerkStore } from "../../../db/store/PerkStore"
import { useCharacterStore } from "../../../manager/CharacterStore"
import { getPerkModuleSlotCount } from "../../../manager/characterSkillUtils"
import { ensureCharacterInitialAstralCoreRewards } from "../../../manager/initialAstralCore"
import { fetchModules, fetchModulesByIds, fetchUserModules } from "../../../services/ModuleService"
import { fetchPerks, fetchPerksByIds, fetchUserPerks } from "../../../services/PerkService"
import { fetchJobById, fetchJobs, fetchUserJobs } from "../../../services/JobService"
import {
  loadCharacterPerkModules,
  saveCharacterPerkModule,
  removeCharacterPerkModule,
} from "../../../services/CharacterSelfCoreService"
import type { LocalContent } from "../../../types/local/Sync"
import type {
  AstralCore,
  Catalog,
  CharacterPerk,
  CharacterPerkModule,
  Element,
  Job,
  Module,
  Perk,
} from "../../../types/Types"
import CatalogModuleIcon from "../../ui/CatalogModuleIcon"
import ContentDetailModal from "../../ui/ContentDetailModal"
import ModulePickerModal from "../../ui/ModulePickerModal"
import PerkDetail from "../Catalog/perks/PerkDetail"
import ModuleDetail from "../Catalog/modules/ModuleDetail"
import RichText from "../../ui/RichText"
import RichTextEditor from "../../ui/RichTextEditor"
import "../../styles/CharacterSelfCore.scss"

const ELEMENT_OPTIONS: { value: Element; label: string }[] = [
  { value: "fire", label: "Fire" },
  { value: "ice", label: "Ice" },
  { value: "wind", label: "Wind" },
  { value: "lightning", label: "Lightning" },
  { value: "earth", label: "Earth" },
  { value: "dark", label: "Dark" },
  { value: "light", label: "Light" },
  { value: "psychic", label: "Psychic" },
]

const EMPTY_MODULES: Module[] = []
const EMPTY_PERKS: Perk[] = []
const EMPTY_JOBS: Job[] = []

interface References {
  modules: Module[]
  perks: Perk[]
  jobs: Job[]
  loaded: boolean
  error: string | null
}

interface OwnedPerkEntry {
  owned: LocalContent<CharacterPerk>
  perk: Perk
  coreId: string | null
}

interface PerkGroup {
  id: string
  name: string
  entries: OwnedPerkEntry[]
}

const EMPTY_REFERENCES: References = {
  modules: EMPTY_MODULES,
  perks: EMPTY_PERKS,
  jobs: EMPTY_JOBS,
  loaded: false,
  error: null,
}

function mergeById<T extends { id: string }>(...lists: T[][]): T[] {
  return [...new Map(lists.flat().map((item) => [item.id, item])).values()]
}

function normalizeName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
}

function getModuleSlotTarget(perk: Perk): string {
  const name = normalizeName(perk.name)
  if (name.includes("gimmickset")) return "gimmick-set"
  if (name.includes("gimmickdraw")) return "gimmick-draw"
  if (name.includes("transformacion")) return "transformacion"
  if (name.includes("gimmick")) return "gimmick"
  if (name.includes("scope")) return "scope"
  return name
}

function isGimmickPerk(perk: Perk): boolean {
  const target = getModuleSlotTarget(perk)
  return target === "gimmick" || target === "gimmick-draw"
}

function isGimmickSetPerk(perk: Perk): boolean {
  return getModuleSlotTarget(perk) === "gimmick-set"
}

function getModuleSlotCount(target: OwnedPerkEntry, entries: OwnedPerkEntry[]): number {
  const selectedRestriction = entries.find((entry) =>
    entry.perk.perk_type === "Restricción" && entry.perk.id === target.owned.selected_restriction_id,
  )
  return getPerkModuleSlotCount(target.perk, entries.map((entry) => entry.perk), selectedRestriction?.perk ?? null)
}

function moduleIsValidForInherentSkill(module: Module): boolean {
  return module.tier <= 2 && !String(module.duration ?? "").toLowerCase().includes("instant")
}

function makePerkGroups(
  entries: OwnedPerkEntry[],
  coresById: Record<string, AstralCore>
): PerkGroup[] {
  const grouped = new Map<string, PerkGroup>()
  for (const entry of entries) {
    const id = entry.coreId ?? "origin"
    const name = id === "origin" ? "Origin" : coresById[id]?.name ?? "Other"
    const group = grouped.get(id) ?? { id, name, entries: [] }
    group.entries.push(entry)
    grouped.set(id, group)
  }
  const origin = grouped.get("origin")
  const rest = [...grouped.values()].filter((group) => group.id !== "origin")
    .sort((a, b) => a.name.localeCompare(b.name))
  return [...(origin ? [origin] : []), ...rest]
}

export default function CharacterSelfCore() {
  const data = useCharacterStore((state) => state.data)
  const loadCharacter = useCharacterStore((state) => state.loadCharacter)
  const updateCharacter = useCharacterStore((state) => state.updateCharacter)
  const updatePerk = useCharacterStore((state) => state.updatePerk)
  const updateSecondaryStats = useCharacterStore((state) => state.updateSecondaryStats)
  const addJob = useCharacterStore((state) => state.addJob)
  const updateJob = useCharacterStore((state) => state.updateJob)
  const removeJob = useCharacterStore((state) => state.removeJob)

  const catalogLoaded = useCatalogStore((state) => state.loaded)
  const loadCatalogs = useCatalogStore((state) => state.loadCatalogs)
  const catalogById = useCatalogStore((state) => state.catalogById)
  const astralCoreById = useCatalogStore((state) => state.astralCoreById)

  const moduleStoreLoaded = useModuleStore((state) => state.loaded)
  const loadModuleStore = useModuleStore((state) => state.load)
  const catalogModulesById = useModuleStore((state) => state.byId)
  const catalogPerksById = usePerkStore((state) => state.byId)
  const perkStoreLoaded = usePerkStore((state) => state.loaded)
  const loadPerkStore = usePerkStore((state) => state.load)

  const [references, setReferences] = useState<References>(EMPTY_REFERENCES)
  const [perkModuleRows, setPerkModuleRows] = useState<CharacterPerkModule[]>([])
  const [activeTab, setActiveTab] = useState<"perks" | "restrictions">("perks")
  const [openSlot, setOpenSlot] = useState<{ perkId: string; position: number } | null>(null)
  const [selectedModule, setSelectedModule] = useState<{ module: Module; catalog: Catalog | null } | null>(null)
  const [selectedPerk, setSelectedPerk] = useState<Perk | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const jobReconcileBusy = useRef(false)
  const notesDirty = useRef(false)

  const character = data?.character
  const characterId = character?.id ?? null
  const ownerId = character?.user_id ?? character?.created_by ?? null
  const ownedModuleIdsKey = [...new Set((data?.modules ?? []).map((entry) => entry.module_id))].sort().join("|")
  const ownedPerkDefinitionIdsKey = [...new Set((data?.perks ?? []).map((entry) => entry.perk_id))].sort().join("|")

  useEffect(() => {
    if (!catalogLoaded) void loadCatalogs()
    if (!moduleStoreLoaded) void loadModuleStore()
    if (!perkStoreLoaded) void loadPerkStore()
  }, [catalogLoaded, loadCatalogs, moduleStoreLoaded, loadModuleStore, perkStoreLoaded, loadPerkStore])

  useEffect(() => {
    if (!ownerId) {
      setReferences({ ...EMPTY_REFERENCES, loaded: true })
      return
    }
    let cancelled = false
    setReferences({ ...EMPTY_REFERENCES, loaded: false })
    void Promise.allSettled([
      fetchModules(),
      fetchUserModules(ownerId),
      fetchModulesByIds(ownedModuleIdsKey ? ownedModuleIdsKey.split("|") : []),
      fetchPerks(),
      fetchUserPerks(ownerId),
      fetchPerksByIds(ownedPerkDefinitionIdsKey ? ownedPerkDefinitionIdsKey.split("|") : []),
      fetchJobs(),
      fetchUserJobs(ownerId),
    ]).then((results) => {
      if (cancelled) return
      const value = <T,>(index: number): T[] => {
        const result = results[index]
        return result.status === "fulfilled" ? result.value as T[] : []
      }
      const failed = results.some((result) => result.status === "rejected")
      setReferences({
        modules: mergeById(value<Module>(0), value<Module>(1), value<Module>(2)),
        perks: mergeById(value<Perk>(3), value<Perk>(4), value<Perk>(5)),
        jobs: mergeById(value<Job>(6), value<Job>(7)),
        loaded: true,
        error: failed ? "Some catalog entries could not be loaded. Locally cached entries are still available." : null,
      })
    })
    return () => { cancelled = true }
  }, [ownerId, ownedModuleIdsKey, ownedPerkDefinitionIdsKey])

  // Include the shared catalogue stores as a fallback. Class-unlock rewards
  // enter the character inventory immediately; these indexes keep their
  // catalogue definitions resolvable even while the Self Core's own fetch is
  // refreshing.
  const moduleById = useMemo(
    () => ({ ...catalogModulesById, ...Object.fromEntries(references.modules.map((module) => [module.id, module])) }),
    [catalogModulesById, references.modules]
  )
  const perkById = useMemo(
    () => ({ ...catalogPerksById, ...Object.fromEntries(references.perks.map((perk) => [perk.id, perk])) }),
    [catalogPerksById, references.perks]
  )

  const ownedPerks = useMemo<OwnedPerkEntry[]>(() => (data?.perks ?? [])
    .map((owned) => {
      const perk = perkById[owned.perk_id]
      if (!perk) return null
      return {
        owned,
        perk,
        coreId: owned.astral_core_id ?? perk.astral_core_id ?? null,
      }
    })
    .filter((entry): entry is OwnedPerkEntry => entry !== null),
  [data?.perks, perkById])

  const ownedPerkIds = useMemo(
    () => new Set((data?.perks ?? []).map((perk) => perk.id)),
    [data?.perks]
  )

  useEffect(() => {
    if (!characterId) {
      setPerkModuleRows([])
      return
    }
    let cancelled = false
    void loadCharacterPerkModules(characterId, ownedPerkIds).then((rows) => {
      if (!cancelled) setPerkModuleRows(rows)
    }).catch((loadError) => {
      console.error("Failed to load perk module slots", loadError)
      if (!cancelled) setError("Could not load the modules assigned to perks.")
    })
    return () => { cancelled = true }
  }, [characterId, ownedPerkIds])

  const ownedModules = useMemo(() => (data?.modules ?? []).flatMap((ownership) => {
    const module = moduleById[ownership.module_id]
    return module ? [{ ownership, module }] : []
  }).sort((a, b) => a.module.tier - b.module.tier || a.module.name.localeCompare(b.module.name)), [data?.modules, moduleById])

  const availableOwnedModules = useMemo(() => [...new Map(ownedModules.map((entry) => [entry.module.id, entry.module])).values()], [ownedModules])

  const moduleCatalogForOwnership = useCallback((ownershipId: string | null | undefined) => {
    const ownership = ownershipId ? data?.modules.find((entry) => entry.id === ownershipId) : undefined
    const catalogId = ownership?.catalog_id ?? (ownership?.source === "catalog" ? ownership.source_id : null)
    return catalogId ? catalogById[catalogId] ?? null : null
  }, [data?.modules, catalogById])

  const perkGroups = useMemo(
    () => makePerkGroups(ownedPerks.filter((entry) => entry.perk.perk_type === (activeTab === "perks" ? "Perk" : "Restricción")), astralCoreById),
    [ownedPerks, activeTab, astralCoreById]
  )

  const syncCharacter = useCallback(async () => {
    if (!ownerId) return
    try {
      await runSync(ownerId)
    } catch (syncError) {
      console.warn("Self Core changes are saved locally and will sync later", syncError)
      setMessage("Saved locally. Changes will sync when the connection is available.")
    }
  }, [ownerId])

  // Backfill the starting core's creation and unlock rewards for characters
  // that existed before these grants were wired into character creation.
  const initialRewardsCheckedFor = useRef<string | null>(null)
  useEffect(() => {
    if (!characterId || initialRewardsCheckedFor.current === characterId) return
    initialRewardsCheckedFor.current = characterId
    let cancelled = false

    void ensureCharacterInitialAstralCoreRewards(characterId).then(async (result) => {
      if (cancelled || (result.modulesAdded === 0 && result.perksAdded === 0)) return
      await loadCharacter(characterId)
      if (!cancelled) await syncCharacter()
    }).catch((rewardError) => {
      console.error("Could not reconcile the starting Astral Core rewards", rewardError)
      if (!cancelled) {
        setError(rewardError instanceof Error
          ? rewardError.message
          : "The starting Astral Core rewards could not be added.")
      }
    })

    return () => { cancelled = true }
  }, [characterId, loadCharacter, syncCharacter])

  useEffect(() => {
    if (!character || !notesDirty.current) return
    const handle = window.setTimeout(() => {
      notesDirty.current = false
      void syncCharacter()
    }, 650)
    return () => window.clearTimeout(handle)
  }, [character?.characterNotes, character?.id, syncCharacter])

  // Job-granting perks own a linked CharacterJob row. Removing the perk removes
  // only the job created by that perk, leaving manually added jobs untouched.
  useEffect(() => {
    if (!data || !references.loaded || jobReconcileBusy.current) return
    const reconcile = async () => {
      jobReconcileBusy.current = true
      let changed = false
      try {
        const desired = ownedPerks.filter((entry) => Boolean(entry.perk.granted_job_id))
        const desiredPerkIds = new Set(desired.map((entry) => entry.owned.id))

        for (const existing of data.jobs.filter((job) => job.source_perk_id && !desiredPerkIds.has(job.source_perk_id))) {
          await removeJob(existing.id)
          changed = true
        }

        for (const entry of desired) {
          const jobId = entry.perk.granted_job_id as string
          let job = references.jobs.find((candidate) => candidate.id === jobId)
          if (!job) job = await fetchJobById(jobId) ?? undefined
          if (!job) continue

          const existing = data.jobs.find((candidate) => candidate.source_perk_id === entry.owned.id)
          const jobFields = {
            job_id: job.id,
            title: job.name,
            effect: "",
            custom_effect: false,
          }
          if (!existing) {
            await addJob({
              character_id: data.character.id,
              ...jobFields,
              reputation: 100,
              source_perk_id: entry.owned.id,
            })
            changed = true
          } else if (existing.job_id !== job.id || existing.title !== job.name) {
            await updateJob(existing.id, jobFields)
            changed = true
          }
        }
      } catch (jobError) {
        console.error("Could not reconcile jobs granted by perks", jobError)
      } finally {
        jobReconcileBusy.current = false
        if (changed) void syncCharacter()
      }
    }
    void reconcile()
  }, [data, references.loaded, references.jobs, ownedPerks, addJob, updateJob, removeJob, syncCharacter])

  const handleElementsChange = async (owned: CharacterPerk, index: number, value: string) => {
    const next: (Element | undefined)[] = [...(owned.selected_elements ?? [])]
    if (value) {
      const selected = value as Element
      const otherIndex = index === 0 ? 1 : 0
      if (next[otherIndex] === selected) next[otherIndex] = undefined
      next[index] = selected
    } else {
      next[index] = undefined
    }
    const selected = next.filter((element): element is Element => Boolean(element)).slice(0, 2)
    setError(null)
    try {
      await updatePerk(owned.id, { selected_elements: selected })
      await syncCharacter()
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save the selected elements.")
    }
  }

  const handleGimmickRestrictionChange = async (owned: CharacterPerk, restrictionId: string) => {
    const selectedEntry = ownedPerks.find((entry) =>
      entry.perk.id === restrictionId && entry.perk.perk_type === "Restricción",
    )
    if (!selectedEntry) {
      setError("A Gimmick must have a restriction equipped. Choose one that this character owns in the Self Core.")
      return
    }

    const currentRestrictionId = owned.selected_restriction_id ?? null
    if (currentRestrictionId === restrictionId) return

    const wouldLoseSetSlot = ownedPerks.some((entry) => isGimmickSetPerk(entry.perk)) &&
      perkModuleRows.some((row) => row.character_perk_id === owned.id && row.position >= 1) &&
      Number(selectedEntry.perk.slots_bonus ?? 0) < 2
    if (wouldLoseSetSlot) {
      setError("Remove the additional Gimmick module before choosing a restriction with fewer than +2 slots.")
      return
    }

    const isReplacement = Boolean(currentRestrictionId)
    const currentSP = Number(data?.secondaryStats.sp ?? 0)
    if (isReplacement && currentSP < 5) {
      setError("Changing a Gimmick restriction costs 5 SP. This character does not have enough SP.")
      return
    }
    setError(null)
    try {
      await updatePerk(owned.id, { selected_restriction_id: restrictionId })
      if (isReplacement) await updateSecondaryStats({ sp: currentSP - 5 })
      await syncCharacter()
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save the Gimmick restriction.")
    }
  }

  const handleNoteChange = (value: string) => {
    notesDirty.current = true
    void updateCharacter({ characterNotes: value })
  }

  const handlePickModule = async (perkEntry: OwnedPerkEntry, position: number, module: Module) => {
    if (!data) return
    const ownership = data.modules.find((entry) => entry.module_id === module.id)
    if (!ownership) {
      setError("That module is no longer in the character's inventory.")
      return
    }
    if (isGimmickPerk(perkEntry.perk)) {
      const hasOwnedRestriction = Boolean(perkEntry.owned.selected_restriction_id) && ownedPerks.some((entry) =>
        entry.perk.id === perkEntry.owned.selected_restriction_id && entry.perk.perk_type === "Restricción",
      )
      if (!hasOwnedRestriction) {
        setError("Choose a Self Core restriction for this Gimmick before equipping its module.")
        return
      }
      if (module.module_type !== "effect") {
        setError("Gimmicks can only equip effect modules.")
        return
      }
      if (perkModuleRows.some((row) => {
        const owner = ownedPerks.find((entry) => entry.owned.id === row.character_perk_id)
        return Boolean(owner && isGimmickPerk(owner.perk)) && row.module_id === module.id &&
          !(row.character_perk_id === perkEntry.owned.id && row.position === position)
      })) {
        setError("Each Gimmick slot must use a different effect module.")
        return
      }
    }
    setError(null)
    try {
      const saved = await saveCharacterPerkModule({
        characterId: data.character.id,
        characterPerkId: perkEntry.owned.id,
        moduleId: module.id,
        characterModuleId: ownership.id,
        position,
      })
      setPerkModuleRows((current) => [
        ...current.filter((row) => row.id !== saved.id && !(row.character_perk_id === saved.character_perk_id && row.position === saved.position)),
        saved,
      ].sort((a, b) => a.position - b.position))
      setOpenSlot(null)
      await syncCharacter()
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not assign that module to the perk.")
    }
  }

  const handleRemoveModule = async (row: CharacterPerkModule) => {
    const owner = ownedPerks.find((entry) => entry.owned.id === row.character_perk_id)
    const changesGimmick = Boolean(owner && isGimmickPerk(owner.perk))
    const currentSP = Number(data?.secondaryStats.sp ?? 0)
    if (changesGimmick && currentSP < 5) {
      setError("Changing a Gimmick module costs 5 SP. This character does not have enough SP.")
      return
    }
    try {
      await removeCharacterPerkModule(row.id)
      setPerkModuleRows((current) => current.filter((entry) => entry.id !== row.id))
      if (changesGimmick) await updateSecondaryStats({ sp: currentSP - 5 })
      await syncCharacter()
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : "Could not remove that module from the perk.")
    }
  }

  if (!data) return <p className="character-self-core-empty">Select a character to view their Self Core.</p>

  const openModuleDetail = (module: Module, ownershipId: string | null | undefined) => {
    setSelectedModule({ module, catalog: moduleCatalogForOwnership(ownershipId) })
  }

  const ModuleDetailWithCatalog = ({ item }: { item: Module }) => (
    <ModuleDetail item={item} catalogContext={selectedModule?.catalog ?? null} />
  )

  return (
    <div className="character-self-core">
      <section className="self-core-modules-section">
        <header className="self-core-section-heading">
          <div><h3>Modules</h3><span>Modules learned by this character, grouped by tier.</span></div>
        </header>
        {ownedModules.length === 0 ? (
          <p className="self-core-empty">No modules in this character's inventory.</p>
        ) : (
          <div className="self-core-module-tiers">
            {[1, 2, 3, 4, 5].map((tier) => {
              const tierModules = ownedModules.filter((entry) => entry.module.tier === tier)
              return (
                <section className="self-core-module-tier" key={tier}>
                  <h4>Tier {tier}</h4>
                  <div className="self-core-module-grid">
                    {tierModules.length === 0 ? <span className="self-core-tier-empty">—</span> : tierModules.map(({ ownership, module }) => {
                      const catalog = moduleCatalogForOwnership(ownership.id)
                      return (
                        <button
                          type="button"
                          className="self-core-module-button"
                          key={ownership.id}
                          title={`${module.name}${catalog ? ` · ${catalog.name}` : ""}`}
                          onClick={() => openModuleDetail(module, ownership.id)}
                        >
                          <CatalogModuleIcon module={module} catalogContext={catalog} alt={module.name} size={36} />
                        </button>
                      )
                    })}
                  </div>
                </section>
              )
            })}
          </div>
        )}
      </section>

      <section className="self-core-perks-section">
        <header className="self-core-section-heading self-core-perks-heading">
          <div><h3>Perks and restrictions</h3><span>Acquired from the character's Origin and unlocked Astral Core classes.</span></div>
          <div className="self-core-tab-switch" role="tablist" aria-label="Perks and restrictions">
            <button type="button" role="tab" aria-selected={activeTab === "perks"} className={activeTab === "perks" ? "is-active" : ""} onClick={() => setActiveTab("perks")}>Perks</button>
            <button type="button" role="tab" aria-selected={activeTab === "restrictions"} className={activeTab === "restrictions" ? "is-active" : ""} onClick={() => setActiveTab("restrictions")}>Restrictions</button>
          </div>
        </header>

        {references.error && <p className="self-core-notice">{references.error}</p>}
        {!references.loaded ? (
          <p className="self-core-empty">Loading perks…</p>
        ) : perkGroups.length === 0 ? (
          <p className="self-core-empty">No {activeTab === "perks" ? "perks" : "restrictions"} acquired yet.</p>
        ) : (
          <div className="self-core-perk-groups">
            {perkGroups.map((group) => (
              <details className="self-core-perk-group" key={group.id} open>
                <summary><span>{group.name}</span><small>{group.entries.length}</small></summary>
                <div className="self-core-perk-list">
                  {group.entries.map((entry) => {
                    const slotCount = getModuleSlotCount(entry, ownedPerks)
                    const isInherentSkill = normalizeName(entry.perk.name).includes("habilidadinnata")
                    const slotRows = perkModuleRows.filter((row) => row.character_perk_id === entry.owned.id)
                    const isElementalVulnerability = normalizeName(entry.perk.name).includes("vulnerabilidadelemental")
                    const elements = entry.owned.selected_elements ?? []

                    return (
                      <article className="self-core-perk-card" key={entry.owned.id}>
                        <div className="self-core-perk-main">
                          {entry.perk.icon && <span className="self-core-perk-icon">{entry.perk.icon}</span>}
                          <div className="self-core-perk-copy">
                            <button type="button" className="self-core-perk-name" onClick={() => setSelectedPerk(entry.perk)}>{entry.perk.name}</button>
                            {entry.perk.description && <div className="self-core-perk-description"><RichText text={entry.perk.description} /></div>}
                            {entry.perk.tags && entry.perk.tags.length > 0 && <div className="self-core-perk-tags">{entry.perk.tags.map((tag) => <span key={tag}>{tag.replace(/_/g, " ")}</span>)}</div>}
                          </div>
                          <button type="button" className="self-core-perk-detail" onClick={() => setSelectedPerk(entry.perk)} aria-label={`View ${entry.perk.name} details`} title="Details">ⓘ</button>
                        </div>

                        {isGimmickPerk(entry.perk) && (
                          <div className="self-core-gimmick-restriction">
                            <label>
                              <span>Equipped restriction</span>
                              <select
                                value={entry.owned.selected_restriction_id ?? ""}
                                onChange={(event) => { void handleGimmickRestrictionChange(entry.owned, event.target.value) }}
                              >
                                <option value="">Choose a Self Core restriction</option>
                                {ownedPerks.filter((candidate) => candidate.perk.perk_type === "Restricción").map((candidate) => (
                                  <option key={candidate.perk.id} value={candidate.perk.id}>
                                    {candidate.perk.name} (+{Number(candidate.perk.slots_bonus ?? 0)} slots)
                                  </option>
                                ))}
                              </select>
                            </label>
                            <small>Initial equipment is free. Changing the restriction or removing an equipped module costs 5 SP during a Laboratory scene.</small>
                            {ownedPerks.some((candidate) => isGimmickSetPerk(candidate.perk)) && (
                              <small>Gimmick Set adds one effect-module slot when this restriction grants +2 slots or more.</small>
                            )}
                          </div>
                        )}

                        {isElementalVulnerability && (
                          <div className="self-core-element-choices">
                            <label><span>Element 1</span><select value={elements[0] ?? ""} onChange={(event) => { void handleElementsChange(entry.owned, 0, event.target.value) }}>
                              <option value="">Choose element</option>
                              {ELEMENT_OPTIONS.map((element) => <option key={element.value} value={element.value} disabled={elements[1] === element.value}>{element.label}</option>)}
                            </select></label>
                            <label><span>Element 2</span><select value={elements[1] ?? ""} onChange={(event) => { void handleElementsChange(entry.owned, 1, event.target.value) }}>
                              <option value="">Choose element</option>
                              {ELEMENT_OPTIONS.map((element) => <option key={element.value} value={element.value} disabled={elements[0] === element.value}>{element.label}</option>)}
                            </select></label>
                          </div>
                        )}

                        {slotCount > 0 && (
                          <div className="self-core-perk-slots">
                            <div className="self-core-perk-slots-heading">
                              <span>Modules</span>
                              <small>{slotRows.length}/{slotCount}</small>
                            </div>
                            <div className="self-core-perk-slot-grid">
                              {Array.from({ length: slotCount }, (_, position) => {
                                const row = slotRows.find((item) => item.position === position)
                                const module = row ? moduleById[row.module_id] : undefined
                                const ownership = row?.character_module_id
                                  ? data.modules.find((item) => item.id === row.character_module_id)
                                  : row ? data.modules.find((item) => item.module_id === row.module_id) : undefined
                                const catalog = ownership ? moduleCatalogForOwnership(ownership.id) : null
                                return (
                                  <div className={`self-core-perk-slot${module ? " is-filled" : " is-empty"}`} key={position}>
                                    {module ? (
                                      <>
                                        <button type="button" className="self-core-perk-slot-module" onClick={() => openModuleDetail(module, ownership?.id)} title={module.name}>
                                          <CatalogModuleIcon module={module} catalogContext={catalog} alt={module.name} size={25} />
                                          <span>{module.name}</span>
                                        </button>
                                        <button type="button" className="self-core-perk-slot-remove" onClick={() => { if (row) void handleRemoveModule(row) }} aria-label={`Remove ${module.name}`}>×</button>
                                      </>
                                    ) : (
                                      <button
                                        type="button"
                                        className="self-core-perk-slot-add"
                                        onClick={() => setOpenSlot({ perkId: entry.owned.id, position })}
                                        disabled={isGimmickPerk(entry.perk) && !entry.owned.selected_restriction_id}
                                        title={isGimmickPerk(entry.perk) && !entry.owned.selected_restriction_id ? "Choose a restriction first" : "Equip module"}
                                      >＋</button>
                                    )}
                                  </div>
                                )
                              })}
                            </div>
                            {isInherentSkill && <small className="self-core-slot-hint">Only Tier 1–2 modules without instant duration are available.</small>}
                          </div>
                        )}
                      </article>
                    )
                  })}
                </div>
              </details>
            ))}
          </div>
        )}
      </section>

      <section className="self-core-notes-section">
        <header className="self-core-section-heading"><div><h3>Character notes</h3><span>Rich text notes and module references for this character.</span></div></header>
        <RichTextEditor
          value={character?.characterNotes ?? ""}
          onChange={handleNoteChange}
          placeholder="Write notes about this character…"
          minHeight={170}
          availableModules={references.modules.length > 0 ? references.modules : undefined}
        />
      </section>

      {message && <p className="self-core-message" role="status">{message}</p>}
      {error && <p className="self-core-message is-error" role="alert">{error}</p>}

      {openSlot && (() => {
        const entry = ownedPerks.find((candidate) => candidate.owned.id === openSlot.perkId)
        if (!entry) return null
        const inherent = normalizeName(entry.perk.name).includes("habilidadinnata")
        const gimmick = isGimmickPerk(entry.perk)
        const modulesUsedByOtherGimmickSlots = new Set(perkModuleRows
          .filter((row) => {
            const owner = ownedPerks.find((candidate) => candidate.owned.id === row.character_perk_id)
            return Boolean(owner && isGimmickPerk(owner.perk)) &&
              !(row.character_perk_id === entry.owned.id && row.position === openSlot.position)
          })
          .map((row) => row.module_id))
        const availableModules = availableOwnedModules
          .filter((module) => (!inherent || moduleIsValidForInherentSkill(module)) &&
            (!gimmick || (module.module_type === "effect" && !modulesUsedByOtherGimmickSlots.has(module.id))))
        return (
          <ModulePickerModal
            availableModules={availableModules}
            selectedIds={perkModuleRows.filter((row) => row.character_perk_id === openSlot.perkId).map((row) => row.module_id)}
            onPick={(module) => { void handlePickModule(entry, openSlot.position, module) }}
            onClose={() => setOpenSlot(null)}
            sortMode="type"
          />
        )
      })()}

      {selectedModule && (
        <ContentDetailModal
          item={selectedModule.module}
          DetailView={ModuleDetailWithCatalog}
          onClose={() => setSelectedModule(null)}
        />
      )}
      {selectedPerk && (
        <ContentDetailModal item={selectedPerk} DetailView={PerkDetail} onClose={() => setSelectedPerk(null)} />
      )}
    </div>
  )
}
