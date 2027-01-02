import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import { runSync } from "../../../db/sync/SyncManager"
import { useCatalogStore } from "../../../db/store/CatalogStore"
import { useModuleStore } from "../../../db/store/ModuleStore"
import { usePerkStore } from "../../../db/store/PerkStore"
import { useSkillRestrictionStore } from "../../../db/store/SkillRestrictionStore"
import { useCharacterStore } from "../../../manager/CharacterStore"
import OriginPerkSelector, { type OriginPerkSelection } from "./OriginPerkSelector"
import { MAX_DISADVANTAGE_POINTS, getAvailableOriginPoints, getDisadvantagePoints } from "../../../manager/originRules"
import { getPerkModuleSlotCount } from "../../../manager/characterSkillUtils"
import { getCharacterPerkRestrictionId, getCharacterPerkRestrictionPatch } from "../../../manager/characterPerkRestriction"
import { ensureCharacterInitialAstralCoreRewards } from "../../../manager/initialAstralCore"
import { fetchModules, fetchModulesByIds, fetchUserModules } from "../../../services/ModuleService"
import { resolveModuleVariant } from "../../../services/moduleVariants"
import { fetchPerks, fetchPerksByIds, fetchUserPerks } from "../../../services/PerkService"
import { fetchJobById, fetchJobs, fetchUserJobs } from "../../../services/JobService"
import { loadCharacterPerkModules, saveCharacterPerkModule, removeCharacterPerkModule } from "../../../services/CharacterSelfCoreService"
import type { LocalContent } from "../../../types/local/Sync"
import type { AstralCore, Catalog, CharacterModule, CharacterPerk, CharacterPerkModule, Element, Job, Module, Perk, SkillRestrictionDef } from "../../../types/Types"
import CatalogModuleIcon from "../../ui/CatalogModuleIcon"
import SlotGrid, { type GridSlot } from "../../ui/SlotGrid"
import ContentDetailModal from "../../ui/ContentDetailModal"
import ModulePickerModal from "../../ui/ModulePickerModal"
import PerkDetail from "../Catalog/perks/PerkDetail"
import ModuleDetail from "../Catalog/modules/ModuleDetail"
import RichText from "../../ui/RichText"
import RichTextEditor from "../../ui/RichTextEditor"
import "../../styles/CharacterSelfCore.scss"

const ELEMENT_OPTIONS: { value: Element; label: string }[] = [
  { value: "fire", label: "Fire" }, { value: "ice", label: "Ice" },
  { value: "wind", label: "Wind" }, { value: "lightning", label: "Lightning" },
  { value: "earth", label: "Earth" }, { value: "dark", label: "Dark" },
  { value: "light", label: "Light" }, { value: "psychic", label: "Psychic" },
]
const EMPTY_MODULES: Module[] = []
const EMPTY_PERKS: Perk[] = []
const EMPTY_JOBS: Job[] = []

interface References { modules: Module[]; perks: Perk[]; jobs: Job[]; loaded: boolean; error: string | null }
interface OwnedPerkEntry { owned: LocalContent<CharacterPerk>; perk: Perk; coreId: string | null }
interface GimmickRestrictionOption { id: string; name: string; slots_bonus?: number | null }
interface PerkGroup { id: string; name: string; entries: OwnedPerkEntry[] }
const EMPTY_REFERENCES: References = { modules: EMPTY_MODULES, perks: EMPTY_PERKS, jobs: EMPTY_JOBS, loaded: false, error: null }

function mergeById<T extends { id: string }>(...lists: T[][]): T[] {
  return [...new Map(lists.flat().map((item) => [item.id, item])).values()]
}
function normalizeName(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "")
}
function getOriginPerkCategory(perk: Perk, coresById: Record<string, AstralCore>, assignedCoreId: string | null = perk.astral_core_id ?? null): "origen" | "desventaja" | null {
  if (perk.perk_type !== "Perk") return null
  const coreName = normalizeName(coresById[assignedCoreId ?? ""]?.name ?? "")
  if (coreName === "origen") return "origen"
  if (coreName === "desventaja") return "desventaja"
  return null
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
function isGimmickSetPerk(perk: Perk): boolean { return getModuleSlotTarget(perk) === "gimmick-set" }
function getModuleSlotCount(target: OwnedPerkEntry, entries: OwnedPerkEntry[], defaultRestrictions: SkillRestrictionDef[] = []): number {
  const restrictionId = getCharacterPerkRestrictionId(target.owned)
  const selectedRestriction = entries.find((entry) => entry.perk.perk_type === "Restricción" && entry.perk.id === restrictionId)?.perk
    ?? defaultRestrictions.find((restriction) => restriction.id === restrictionId)
  return getPerkModuleSlotCount(target.perk, entries.map((entry) => entry.perk), selectedRestriction ?? null)
}
function moduleIsValidForInherentSkill(module: Module): boolean {
  return module.tier <= 2 && !String(module.duration ?? "").toLowerCase().includes("instant")
}
function getCharacterModuleCatalogId(ownership: CharacterModule): string | null {
  return ownership.catalog_id ?? (ownership.source === "catalog" ? ownership.source_id ?? null : null)
}
function makePerkGroups(entries: OwnedPerkEntry[], coresById: Record<string, AstralCore>): PerkGroup[] {
  const grouped = new Map<string, PerkGroup>()
  for (const entry of entries) {
    const id = entry.coreId ?? "neutral"
    const name = id === "neutral" ? "Sin Astral Core" : coresById[id]?.name ?? "Other"
    const group = grouped.get(id) ?? { id, name, entries: [] }
    group.entries.push(entry)
    grouped.set(id, group)
  }
  const neutral = grouped.get("neutral")
  const rest = [...grouped.values()].filter((group) => group.id !== "neutral").sort((a, b) => a.name.localeCompare(b.name))
  return [...(neutral ? [neutral] : []), ...rest]
}

export default function CharacterSelfCore() {
  const data = useCharacterStore((state) => state.data)
  const loadCharacter = useCharacterStore((state) => state.loadCharacter)
  const updateCharacter = useCharacterStore((state) => state.updateCharacter)
  const updatePerk = useCharacterStore((state) => state.updatePerk)
  const addPerk = useCharacterStore((state) => state.addPerk)
  const removePerk = useCharacterStore((state) => state.removePerk)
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
  const defaultRestrictionDefs = useSkillRestrictionStore((state) => state.baseDefs)
  const restrictionsLoaded = useSkillRestrictionStore((state) => state.loaded)
  const loadRestrictionDefs = useSkillRestrictionStore((state) => state.load)

  const [references, setReferences] = useState<References>(EMPTY_REFERENCES)
  const [perkModuleRows, setPerkModuleRows] = useState<CharacterPerkModule[]>([])
  const [activeTab, setActiveTab] = useState<"perks" | "restrictions">("perks")
  const [openSlot, setOpenSlot] = useState<{ perkId: string; position: number } | null>(null)
  const [selectedModule, setSelectedModule] = useState<{ module: Module; catalog: Catalog | null; catalogId: string | null } | null>(null)
  const [selectedPerk, setSelectedPerk] = useState<Perk | null>(null)
  const [originPickerOpen, setOriginPickerOpen] = useState(false)
  const [originSaving, setOriginSaving] = useState(false)
  const [originSelection, setOriginSelection] = useState<OriginPerkSelection>({ originPerkIds: [], disadvantagePerkIds: [] })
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
    if (!restrictionsLoaded) void loadRestrictionDefs()
  }, [catalogLoaded, loadCatalogs, moduleStoreLoaded, loadModuleStore, perkStoreLoaded, loadPerkStore, restrictionsLoaded, loadRestrictionDefs])

  useEffect(() => {
    if (!ownerId) { setReferences({ ...EMPTY_REFERENCES, loaded: true }); return }
    let cancelled = false
    setReferences({ ...EMPTY_REFERENCES, loaded: false })
    void Promise.allSettled([
      fetchModules(), fetchUserModules(ownerId), fetchModulesByIds(ownedModuleIdsKey ? ownedModuleIdsKey.split("|") : []),
      fetchPerks(), fetchUserPerks(ownerId), fetchPerksByIds(ownedPerkDefinitionIdsKey ? ownedPerkDefinitionIdsKey.split("|") : []),
      fetchJobs(), fetchUserJobs(ownerId),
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

  const moduleById = useMemo(() => ({ ...catalogModulesById, ...Object.fromEntries(references.modules.map((module) => [module.id, module])) }), [catalogModulesById, references.modules])
  const perkById = useMemo(() => ({ ...catalogPerksById, ...Object.fromEntries(references.perks.map((perk) => [perk.id, perk])) }), [catalogPerksById, references.perks])

  const ownedPerks = useMemo<OwnedPerkEntry[]>(() => (data?.perks ?? []).map((owned) => {
    const perk = perkById[owned.perk_id]
    return perk ? { owned, perk, coreId: owned.astral_core_id ?? perk.astral_core_id ?? null } : null
  }).filter((entry): entry is OwnedPerkEntry => entry !== null), [data?.perks, perkById])
  const gimmickRestrictionOptions = useMemo(() => {
    const options: GimmickRestrictionOption[] = [
      ...defaultRestrictionDefs.map(({ id, name, slots_bonus }) => ({ id, name, slots_bonus })),
      ...ownedPerks.filter((entry) => entry.perk.perk_type === "Restricción").map(({ perk }) => ({ id: perk.id, name: perk.name, slots_bonus: perk.slots_bonus ?? 0 })),
    ]
    return [...new Map(options.map((option) => [option.id, option])).values()]
  }, [defaultRestrictionDefs, ownedPerks])
  const gimmickRestrictionById = useMemo(() => new Map(gimmickRestrictionOptions.map((option) => [option.id, option] as const)), [gimmickRestrictionOptions])
  const ownedPerkIds = useMemo(() => new Set((data?.perks ?? []).map((perk) => perk.id)), [data?.perks])

  useEffect(() => {
    if (!characterId) { setPerkModuleRows([]); return }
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
  // A base module can be owned from several constellations. Keep one grid icon
  // per base module; ModuleDetail resolves all owned versions into its tabs.
  const uniqueOwnedModules = useMemo(() => [...new Map(ownedModules.map((entry) => [entry.module.id, entry])).values()], [ownedModules])
  const availableOwnedModules = useMemo(() => [...new Map(ownedModules.map((entry) => [entry.module.id, entry.module])).values()], [ownedModules])
  const ownedCatalogIdsByModule = useMemo(() => {
    const result: Record<string, string[]> = {}
    for (const ownership of data?.modules ?? []) {
      const catalogId = getCharacterModuleCatalogId(ownership)
      if (!catalogId) continue
      const current = result[ownership.module_id] ?? []
      if (!current.includes(catalogId)) result[ownership.module_id] = [...current, catalogId]
    }
    return result
  }, [data?.modules])

  const moduleCatalogForOwnership = useCallback((ownershipId: string | null | undefined) => {
    const ownership = ownershipId ? data?.modules.find((entry) => entry.id === ownershipId) : undefined
    const catalogId = ownership ? getCharacterModuleCatalogId(ownership) : null
    return catalogId ? catalogById[catalogId] ?? null : null
  }, [data?.modules, catalogById])

  const perkGroups = useMemo(() => makePerkGroups(ownedPerks.filter((entry) => entry.perk.perk_type === (activeTab === "perks" ? "Perk" : "Restricción")), astralCoreById), [ownedPerks, activeTab, astralCoreById])
  const syncCharacter = useCallback(async () => {
    if (!ownerId) return
    try { await runSync(ownerId) }
    catch (syncError) {
      console.warn("Self Core changes are saved locally and will sync later", syncError)
      setMessage("Saved locally. Changes will sync when the connection is available.")
    }
  }, [ownerId])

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
      if (!cancelled) setError(rewardError instanceof Error ? rewardError.message : "The starting Astral Core rewards could not be added.")
    })
    return () => { cancelled = true }
  }, [characterId, loadCharacter, syncCharacter])

  useEffect(() => {
    if (!character || !notesDirty.current) return
    const handle = window.setTimeout(() => { notesDirty.current = false; void syncCharacter() }, 650)
    return () => window.clearTimeout(handle)
  }, [character?.characterNotes, character?.id, syncCharacter])

  useEffect(() => {
    if (!data || !references.loaded || jobReconcileBusy.current) return
    const reconcile = async () => {
      jobReconcileBusy.current = true
      let changed = false
      try {
        const desired = ownedPerks.filter((entry) => Boolean(entry.perk.granted_job_id))
        const desiredPerkIds = new Set(desired.map((entry) => entry.owned.id))
        for (const existing of data.jobs.filter((job) => job.source_perk_id && !desiredPerkIds.has(job.source_perk_id))) {
          await removeJob(existing.id); changed = true
        }
        for (const entry of desired) {
          const jobId = entry.perk.granted_job_id as string
          let job = references.jobs.find((candidate) => candidate.id === jobId)
          if (!job) job = await fetchJobById(jobId) ?? undefined
          if (!job) continue
          const existing = data.jobs.find((candidate) => candidate.source_perk_id === entry.owned.id)
          const jobFields = { job_id: job.id, title: job.name, effect: "", custom_effect: false }
          if (!existing) {
            await addJob({ character_id: data.character.id, ...jobFields, reputation: 100, source_perk_id: entry.owned.id }); changed = true
          } else if (existing.job_id !== job.id || existing.title !== job.name) {
            await updateJob(existing.id, jobFields); changed = true
          }
        }
      } catch (jobError) { console.error("Could not reconcile perk jobs", jobError) }
      finally { jobReconcileBusy.current = false; if (changed) void syncCharacter() }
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
    } else next[index] = undefined
    const selected = next.filter((element): element is Element => Boolean(element)).slice(0, 2)
    setError(null)
    try { await updatePerk(owned.id, { selected_elements: selected }); await syncCharacter() }
    catch (saveError) { setError(saveError instanceof Error ? saveError.message : "Could not save the selected elements.") }
  }

  const handleGimmickRestrictionChange = async (owned: CharacterPerk, restrictionId: string) => {
    const selectedRestriction = gimmickRestrictionById.get(restrictionId)
    if (!selectedRestriction) { setError("A Gimmick must have a restriction equipped. Choose a default restriction or one this character owns in the Self Core."); return }
    const currentRestrictionId = getCharacterPerkRestrictionId(owned)
    if (currentRestrictionId === restrictionId) return
    const wouldLoseSetSlot = ownedPerks.some((entry) => isGimmickSetPerk(entry.perk)) && perkModuleRows.some((row) => row.character_perk_id === owned.id && row.position >= 1) && Number(selectedRestriction.slots_bonus ?? 0) < 2
    if (wouldLoseSetSlot) { setError("Remove the additional Gimmick module before choosing a restriction with fewer than +2 slots."); return }
    const isReplacement = Boolean(currentRestrictionId)
    const currentSP = Number(data?.secondaryStats.sp ?? 0)
    if (isReplacement && currentSP < 5) { setError("Changing a Gimmick restriction costs 5 SP. This character does not have enough SP."); return }
    setError(null)
    try {
      const source = defaultRestrictionDefs.some((restriction) => restriction.id === restrictionId) ? "builtin" : "perk"
      await updatePerk(owned.id, getCharacterPerkRestrictionPatch(restrictionId, source))
      if (isReplacement) await updateSecondaryStats({ sp: currentSP - 5 })
      await syncCharacter()
    } catch (saveError) { setError(saveError instanceof Error ? saveError.message : "Could not save the Gimmick restriction.") }
  }

  const openOriginPicker = () => {
    const currentOrigins = ownedPerks.filter((entry) => getOriginPerkCategory(entry.perk, astralCoreById, entry.coreId) !== null)
    setOriginSelection({
      originPerkIds: currentOrigins.filter((entry) => getOriginPerkCategory(entry.perk, astralCoreById, entry.coreId) === "origen").map((entry) => entry.perk.id),
      disadvantagePerkIds: currentOrigins.filter((entry) => getOriginPerkCategory(entry.perk, astralCoreById, entry.coreId) === "desventaja").map((entry) => entry.perk.id),
    })
    setOriginPickerOpen(true)
    setError(null)
  }

  const saveOriginSelection = async () => {
    if (!data || originSaving) return
    setOriginSaving(true)
    setError(null)
    try {
      const currentEntries = ownedPerks.filter((entry) => getOriginPerkCategory(entry.perk, astralCoreById, entry.coreId) !== null)
      const selectedOriginDefinitions = originSelection.originPerkIds.map((id) => perkById[id]).filter((perk): perk is Perk => Boolean(perk))
      const selectedDisadvantageDefinitions = originSelection.disadvantagePerkIds.map((id) => perkById[id]).filter((perk): perk is Perk => Boolean(perk))
      if (selectedOriginDefinitions.length !== originSelection.originPerkIds.length || selectedDisadvantageDefinitions.length !== originSelection.disadvantagePerkIds.length) {
        throw new Error("One or more selected Origen perks could not be loaded. Reopen the selector and try again.")
      }
      const disadvantagePoints = getDisadvantagePoints(selectedDisadvantageDefinitions.map((perk) => perk.tier))
      if (disadvantagePoints > MAX_DISADVANTAGE_POINTS) throw new Error("Desventajas can grant at most 4 Origen points in total.")
      const availablePoints = getAvailableOriginPoints(selectedDisadvantageDefinitions.map((perk) => perk.tier))
      const spentPoints = selectedOriginDefinitions.reduce((sum, perk) => sum + Math.max(0, Number(perk.tier) || 0), 0)
      if (spentPoints > availablePoints) throw new Error("The selected Orígenes cost more points than are available. The maximum Origen budget is 5 points.")
      if (selectedDisadvantageDefinitions.some((perk) => getOriginPerkCategory(perk, astralCoreById) !== "desventaja") || selectedOriginDefinitions.some((perk) => getOriginPerkCategory(perk, astralCoreById) !== "origen")) {
        throw new Error("The selected perks no longer match the Origen and Desventaja categories.")
      }
      const nextIds = new Set([...originSelection.originPerkIds, ...originSelection.disadvantagePerkIds])
      for (const entry of currentEntries) {
        if (nextIds.has(entry.perk.id)) continue
        const linkedRows = perkModuleRows.filter((row) => row.character_perk_id === entry.owned.id)
        for (const row of linkedRows) await removeCharacterPerkModule(row.id)
        setPerkModuleRows((rows) => rows.filter((row) => row.character_perk_id !== entry.owned.id))
        await removePerk(entry.owned.id)
      }

      for (const perkId of nextIds) {
        const perk = perkById[perkId]
        if (!perk) throw new Error(`Could not load the selected perk: ${perkId}`)
        const isDisadvantage = getOriginPerkCategory(perk, astralCoreById) === "desventaja"
        const levelCost = isDisadvantage ? 0 : Math.max(0, Number(perk.tier) || 0)
        const existing = currentEntries.find((entry) => entry.perk.id === perkId)
        if (existing) {
          if (Number(existing.owned.level_cost ?? 0) !== levelCost) await updatePerk(existing.owned.id, { level_cost: levelCost })
          continue
        }
        await addPerk({
          character_id: data.character.id,
          perk_id: perk.id,
          catalog_id: null,
          astral_core_id: perk.astral_core_id ?? null,
          level_cost: levelCost,
        })
      }
      await syncCharacter()
      setOriginPickerOpen(false)
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save the Origen selection.")
    } finally {
      setOriginSaving(false)
    }
  }

  const handleNoteChange = (value: string) => { notesDirty.current = true; void updateCharacter({ characterNotes: value }) }

  const handlePickModule = async (perkEntry: OwnedPerkEntry, position: number, module: Module) => {
    if (!data) return
    const selectedCatalogId = module.source_catalog_id ?? null
    const ownership = data.modules.find((entry) => entry.module_id === module.id && getCharacterModuleCatalogId(entry) === selectedCatalogId)
    if (!ownership) { setError("That module is no longer owned from the selected constellation."); return }

    const inherent = normalizeName(perkEntry.perk.name).includes("habilidadinnata")
    if (inherent && !moduleIsValidForInherentSkill(module)) {
      setError("Inherent Skill only accepts Tier 1–2 modules without instant duration.")
      return
    }
    if (isGimmickPerk(perkEntry.perk)) {
      const selectedRestrictionId = getCharacterPerkRestrictionId(perkEntry.owned)
      const hasValidRestriction = Boolean(selectedRestrictionId) && gimmickRestrictionById.has(selectedRestrictionId as string)
      if (!hasValidRestriction) { setError("Choose a default restriction or a restriction owned in the Self Core before equipping this Gimmick module."); return }
      if (module.module_type !== "effect") { setError("Gimmicks can only equip effect modules."); return }
      if (perkModuleRows.some((row) => {
        const owner = ownedPerks.find((entry) => entry.owned.id === row.character_perk_id)
        return Boolean(owner && isGimmickPerk(owner.perk)) && row.module_id === module.id && !(row.character_perk_id === perkEntry.owned.id && row.position === position)
      })) { setError("Each Gimmick slot must use a different effect module."); return }
    }
    setError(null)
    try {
      const saved = await saveCharacterPerkModule({
        characterId: data.character.id,
        characterPerkId: perkEntry.owned.id,
        moduleId: module.id,
        characterModuleId: ownership.id,
        catalogId: selectedCatalogId,
        position,
      })
      setPerkModuleRows((current) => [...current.filter((row) => row.id !== saved.id && !(row.character_perk_id === saved.character_perk_id && row.position === saved.position)), saved].sort((a, b) => a.position - b.position))
      setOpenSlot(null)
      await syncCharacter()
    } catch (saveError) { setError(saveError instanceof Error ? saveError.message : "Could not assign that module to the perk.") }
  }

  const handleRemoveModule = async (row: CharacterPerkModule) => {
    const owner = ownedPerks.find((entry) => entry.owned.id === row.character_perk_id)
    const changesGimmick = Boolean(owner && isGimmickPerk(owner.perk))
    const currentSP = Number(data?.secondaryStats.sp ?? 0)
    if (changesGimmick && currentSP < 5) { setError("Changing a Gimmick module costs 5 SP. This character does not have enough SP."); return }
    try {
      await removeCharacterPerkModule(row.id)
      setPerkModuleRows((current) => current.filter((entry) => entry.id !== row.id))
      if (changesGimmick) await updateSecondaryStats({ sp: currentSP - 5 })
      await syncCharacter()
    } catch (removeError) { setError(removeError instanceof Error ? removeError.message : "Could not remove that module from the perk.") }
  }

  if (!data) return <p className="character-self-core-empty">Select a character to view their Self Core.</p>
  const openModuleDetail = (module: Module, ownershipId: string | null | undefined) => {
    const ownership = ownershipId ? data.modules.find((entry) => entry.id === ownershipId) : undefined
    const catalogId = ownership ? getCharacterModuleCatalogId(ownership) : null
    setSelectedModule({ module, catalog: moduleCatalogForOwnership(ownershipId), catalogId })
  }
  const ModuleDetailWithCatalog = ({ item }: { item: Module }) => <ModuleDetail item={item} catalogContext={selectedModule?.catalog ?? null} fixedCatalogId={selectedModule?.catalogId ?? null} fixedCatalogContext />

  return (
    <div className="character-self-core">
      <section className="self-core-modules-section">
        <header className="self-core-section-heading"><div><h3>Modules</h3></div></header>
        {uniqueOwnedModules.length === 0 ? <p className="self-core-empty">No modules yet.</p> : (
          <div className="self-core-module-tiers">{[1, 2, 3, 4, 5].map((tier) => {
            const tierModules = uniqueOwnedModules.filter((entry) => entry.module.tier === tier)
            return <section className="self-core-module-tier" key={tier}><h4>Tier {tier}</h4><div className="self-core-module-grid">
              {tierModules.length === 0 ? <span className="self-core-tier-empty">—</span> : tierModules.map(({ ownership, module }) => {
                const catalog = moduleCatalogForOwnership(ownership.id)
                const displayed = resolveModuleVariant(module, catalog?.id ?? null)
                return <button type="button" className="self-core-module-button" key={module.id} title={`${displayed.name}${catalog ? ` · ${catalog.name}` : ""}`} onClick={() => openModuleDetail(module, ownership.id)}><CatalogModuleIcon module={module} catalogContext={catalog} alt={displayed.name} size={36} /></button>
              })}
            </div></section>
          })}</div>
        )}
      </section>

      <section className="self-core-perks-section">
        <header className="self-core-section-heading self-core-perks-heading">
          <div><h3>Perks and restrictions</h3></div>
          <div className="self-core-perks-heading-actions">
            {activeTab === "perks" && <button type="button" className="self-core-origin-edit-button" onClick={openOriginPicker} disabled={!references.loaded}>Modificar Origen</button>}
            <div className="self-core-tab-switch" role="tablist" aria-label="Perks and restrictions">
            <button type="button" role="tab" aria-selected={activeTab === "perks"} className={activeTab === "perks" ? "is-active" : ""} onClick={() => setActiveTab("perks")}>Perks</button>
            <button type="button" role="tab" aria-selected={activeTab === "restrictions"} className={activeTab === "restrictions" ? "is-active" : ""} onClick={() => setActiveTab("restrictions")}>Restrictions</button>
            </div>
          </div>
        </header>
        {references.error && <p className="self-core-notice">{references.error}</p>}
        {!references.loaded ? <p className="self-core-empty">Loading perks…</p> : perkGroups.length === 0 ? <p className="self-core-empty">No {activeTab === "perks" ? "perks" : "restrictions"} acquired yet.</p> : (
          <div className="self-core-perk-groups">{perkGroups.map((group) => <details className="self-core-perk-group" key={group.id} open>
            <summary><span>{group.name}</span><small>{group.entries.length}</small></summary>
            <div className="self-core-perk-list">{group.entries.map((entry) => {
              const slotCount = getModuleSlotCount(entry, ownedPerks, defaultRestrictionDefs)
              const isInherentSkill = normalizeName(entry.perk.name).includes("habilidadinnata")
              const slotRows = perkModuleRows.filter((row) => row.character_perk_id === entry.owned.id)
              const gridSlots: GridSlot[] = Array.from({ length: slotCount }, (_, position) => {
                const row = slotRows.find((item) => item.position === position)
                const module = row ? moduleById[row.module_id] : undefined
                if (!row || !module) return null
                const ownership = row.character_module_id
                  ? data.modules.find((item) => item.id === row.character_module_id)
                  : data.modules.find((item) => item.module_id === row.module_id && getCharacterModuleCatalogId(item) === (row.catalog_id ?? null))
                const catalogId = row.catalog_id ?? (ownership ? getCharacterModuleCatalogId(ownership) : null)
                return {
                  id: row.id,
                  skill_id: entry.owned.id,
                  module_id: row.module_id,
                  position,
                  sp_cost: 0,
                  catalog_id: catalogId,
                  module,
                }
              })
              const isElementalVulnerability = normalizeName(entry.perk.name).includes("vulnerabilidadelemental")
              const elements = entry.owned.selected_elements ?? []
              return <article className={`self-core-perk-card${entry.perk.perk_type === "Perk" ? " is-perk-card" : ""}`} key={entry.owned.id}>
                <div className="self-core-perk-main">
                  {entry.perk.icon && <span className="self-core-perk-icon">{entry.perk.icon}</span>}
                  <div className="self-core-perk-copy">
                    <button type="button" className="self-core-perk-name" onClick={() => setSelectedPerk(entry.perk)}>{entry.perk.name}</button>
                    {entry.perk.description && <div className="self-core-perk-description"><RichText text={entry.perk.description} /></div>}
                    {entry.perk.tags && entry.perk.tags.length > 0 && <div className="self-core-perk-tags">{entry.perk.tags.map((tag) => <span key={tag}>{tag.replace(/_/g, " ")}</span>)}</div>}
                  </div>
                </div>

                {isGimmickPerk(entry.perk) && <div className="self-core-gimmick-restriction"><label><span>Equipped restriction</span><select value={getCharacterPerkRestrictionId(entry.owned) ?? ""} onChange={(event) => { void handleGimmickRestrictionChange(entry.owned, event.target.value) }} disabled={!restrictionsLoaded}><option value="">{restrictionsLoaded ? "Choose a restriction" : "Loading restrictions…"}</option>{defaultRestrictionDefs.length > 0 && <optgroup label="Default restrictions">{defaultRestrictionDefs.map((restriction) => <option key={restriction.id} value={restriction.id}>{restriction.name} (+{Number(restriction.slots_bonus ?? 0)} slots)</option>)}</optgroup>}{ownedPerks.some((candidate) => candidate.perk.perk_type === "Restricción" && !defaultRestrictionDefs.some((restriction) => restriction.id === candidate.perk.id)) && <optgroup label="Owned restrictions">{ownedPerks.filter((candidate) => candidate.perk.perk_type === "Restricción" && !defaultRestrictionDefs.some((restriction) => restriction.id === candidate.perk.id)).map((candidate) => <option key={candidate.perk.id} value={candidate.perk.id}>{candidate.perk.name} (+{Number(candidate.perk.slots_bonus ?? 0)} slots)</option>)}</optgroup>}</select></label>{ownedPerks.some((candidate) => isGimmickSetPerk(candidate.perk))}</div>}

                {isElementalVulnerability && <div className="self-core-element-choices">
                  <label><span>Element 1</span><select value={elements[0] ?? ""} onChange={(event) => { void handleElementsChange(entry.owned, 0, event.target.value) }}><option value="">Choose element</option>{ELEMENT_OPTIONS.map((element) => <option key={element.value} value={element.value} disabled={elements[1] === element.value}>{element.label}</option>)}</select></label>
                  <label><span>Element 2</span><select value={elements[1] ?? ""} onChange={(event) => { void handleElementsChange(entry.owned, 1, event.target.value) }}><option value="">Choose element</option>{ELEMENT_OPTIONS.map((element) => <option key={element.value} value={element.value} disabled={elements[0] === element.value}>{element.label}</option>)}</select></label>
                </div>}

                {slotCount > 0 && <div className="self-core-perk-slots">
                  <div className="self-core-perk-slots-heading"><span>Modules</span><small>{slotRows.length}/{slotCount}</small></div>
                  <SlotGrid
                    slots={gridSlots}
                    mode="edit"
                    onSlotClick={(position) => setOpenSlot({ perkId: entry.owned.id, position })}
                    onSlotRemove={(position) => {
                      const row = slotRows.find((item) => item.position === position)
                      if (row) void handleRemoveModule(row)
                    }}
                    className="self-core-perk-slot-grid"
                  />
                  {isInherentSkill && <small className="self-core-slot-hint">Only Tier 1–2 modules without instant duration are available.</small>}
                </div>}
              </article>
            })}</div>
          </details>)}</div>
        )}
      </section>

      <section className="self-core-notes-section"><header className="self-core-section-heading"><div><h3>Character notes</h3></div></header><RichTextEditor value={character?.characterNotes ?? ""} onChange={handleNoteChange} placeholder="Write a note here..." minHeight={170} availableModules={references.modules.length > 0 ? references.modules : undefined} /></section>
      {message && <p className="self-core-message" role="status">{message}</p>}
      {error && <p className="self-core-message is-error" role="alert">{error}</p>}

      {originPickerOpen && createPortal(
        <div className="origin-perk-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !originSaving) setOriginPickerOpen(false) }}>
          <section className="origin-perk-modal" role="dialog" aria-modal="true" aria-labelledby="origin-perk-modal-title">
            <header className="origin-perk-modal-header">
              <div><span>SELF CORE</span><h2 id="origin-perk-modal-title">Modificar Origen</h2></div>
              <button type="button" onClick={() => setOriginPickerOpen(false)} disabled={originSaving} aria-label="Close"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3 3 13" /></svg></button>
            </header>
            <div className="origin-perk-modal-content">
              {error && <p className="origin-perk-error" role="alert">{error}</p>}
              <OriginPerkSelector value={originSelection} onChange={setOriginSelection} ownerId={ownerId} />
            </div>
            <footer className="origin-perk-modal-actions">
              <button type="button" className="character-secondary-action" onClick={() => setOriginPickerOpen(false)} disabled={originSaving}>Cancel</button>
              <button type="button" className="character-create-button" onClick={() => { void saveOriginSelection() }} disabled={originSaving}>{originSaving ? "Saving…" : "Save Origen"}</button>
            </footer>
          </section>
        </div>,
        document.body,
      )}

      {openSlot && (() => {
        const entry = ownedPerks.find((candidate) => candidate.owned.id === openSlot.perkId)
        if (!entry) return null
        const gimmick = isGimmickPerk(entry.perk)
        const modulesUsedByOtherGimmickSlots = new Set(perkModuleRows.filter((row) => {
          const owner = ownedPerks.find((candidate) => candidate.owned.id === row.character_perk_id)
          return Boolean(owner && isGimmickPerk(owner.perk)) && !(row.character_perk_id === entry.owned.id && row.position === openSlot.position)
        }).map((row) => row.module_id))
        const availableModules = availableOwnedModules.filter((module) => !gimmick || !modulesUsedByOtherGimmickSlots.has(module.id))
        return <ModulePickerModal
          availableModules={availableModules}
          selectedIds={slotRowsForPerk(perkModuleRows, entry.owned.id).map((row) => row.module_id)}
          ownedCatalogIdsByModule={ownedCatalogIdsByModule}
          onPick={(module) => { void handlePickModule(entry, openSlot.position, module) }}
          onClose={() => setOpenSlot(null)}
          sortMode="type"
        />
      })()}

      {selectedModule && <ContentDetailModal item={selectedModule.module} DetailView={ModuleDetailWithCatalog} onClose={() => setSelectedModule(null)} />}
      {selectedPerk && <ContentDetailModal item={selectedPerk} DetailView={PerkDetail} onClose={() => setSelectedPerk(null)} />}
    </div>
  )
}

function slotRowsForPerk(rows: CharacterPerkModule[], perkId: string): CharacterPerkModule[] {
  return rows.filter((row) => row.character_perk_id === perkId)
}
