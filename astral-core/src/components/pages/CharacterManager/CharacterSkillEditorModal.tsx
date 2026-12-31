import { useEffect, useMemo, useRef, useState, type FormEvent } from "react"
import { createPortal } from "react-dom"
import type { Module, SkillWithModules, SkillRestrictionDef, StatKey } from "../../../types/Types"
import { BASE_SLOT_COUNT, MAX_SKILL_RESTRICTIONS, MASOQUISTA_MAX_SKILL_RESTRICTIONS } from "../../../types/core/Skill"
import { getSkillSPMultiplier } from "../../../services/CharacterSelfCoreService"
import { getSkillModuleEpCost, getSkillStatRequirements } from "../../../services/skillModuleRules"
import { useCharacterStore } from "../../../manager/CharacterStore"
import { usePerkStore } from "../../../db/store/PerkStore"
import SlotGrid, { type GridSlot } from "../../ui/SlotGrid"
import SlotListView from "../../ui/SlotListView"
import ModulePickerModal from "../../ui/ModulePickerModal"
import ContentDetailModal from "../../ui/ContentDetailModal"
import ModuleDetail from "../Catalog/modules/ModuleDetail"
import { resolveModuleVariant } from "../../../services/moduleVariants"
import BatteryIcon from "../../ui/BatteryIcon"
import SkillTypeIcon from "../../ui/SkillTypeIcon"
import { PRIMARY_STATS, STAT_LABELS } from "../Catalog/skills/skillsConfig"
import "../../styles/SkillEditor.scss"
import "../../styles/CharacterSkills.scss"

export interface CharacterSkillSavePayload {
  skillId: string
  name: string
  description: string
  statA: StatKey
  statB: StatKey
  moduleIds: (string | null)[]
  moduleCatalogIds: (string | null)[]
  restrictionIds: string[]
  slots: number
  baseSPCost: number
  spCost: number
  epCost: number
  publish: boolean
  invocationInheritStats: boolean
  invocationInheritSkills: boolean
}

interface CharacterSkillEditorModalProps {
  initialData?: SkillWithModules | null
  draftPayload?: CharacterSkillSavePayload | null
  isEditing: boolean
  ownerId: string
  previousSPCost: number
  ownedModules: Module[]
  allModules: Module[]
  ownedRestrictions: SkillRestrictionDef[]
  maxRestrictions?: number
  availableSP: number
  onSave: (payload: CharacterSkillSavePayload) => Promise<void>
  onAutoDraftSave?: (payload: CharacterSkillSavePayload) => void | Promise<void>
  onDelete?: () => Promise<void>
  onClose: () => void
}

function normalizePerkName(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "")
}

export default function CharacterSkillEditorModal({
  initialData,
  draftPayload,
  isEditing,
  ownerId,
  previousSPCost,
  ownedModules,
  allModules,
  ownedRestrictions,
  maxRestrictions = MAX_SKILL_RESTRICTIONS,
  availableSP,
  onSave,
  onAutoDraftSave,
  onDelete,
  onClose,
}: CharacterSkillEditorModalProps) {
  const ownedCharacterPerks = useCharacterStore((state) => state.data?.perks ?? [])
  const ownedCharacterModules = useCharacterStore((state) => state.data?.modules ?? [])
  const perkDefinitions = usePerkStore((state) => state.perks)
  const perkStoreLoaded = usePerkStore((state) => state.loaded)
  const loadPerks = usePerkStore((state) => state.load)
  useEffect(() => { if (!perkStoreLoaded) void loadPerks() }, [perkStoreLoaded, loadPerks])
  const hasMasoquista = useMemo(() => {
    const acquiredIds = new Set(ownedCharacterPerks.map((entry) => entry.perk_id))
    return perkDefinitions.some((perk) => acquiredIds.has(perk.id) && normalizePerkName(perk.name) === "masoquista")
  }, [ownedCharacterPerks, perkDefinitions])
  const restrictionLimit = Math.max(maxRestrictions, hasMasoquista ? MASOQUISTA_MAX_SKILL_RESTRICTIONS : MAX_SKILL_RESTRICTIONS)

  const [skillId] = useState(draftPayload?.skillId ?? (isEditing && initialData?.created_by === ownerId ? initialData.id : crypto.randomUUID()))
  const seededModuleIds = draftPayload?.moduleIds ?? (initialData ? initialData.modules.map((slot) => slot?.module_id ?? null) : Array(BASE_SLOT_COUNT).fill(null))
  const seededModuleCatalogIds = draftPayload?.moduleCatalogIds ?? (initialData ? initialData.modules.map((slot) =>
    slot?.catalog_id === undefined
      ? slot?.module?.source_catalog_id ?? slot?.module?.origin_catalog_id ?? null
      : slot.catalog_id
  ) : Array(BASE_SLOT_COUNT).fill(null))
  const [name, setName] = useState(draftPayload?.name ?? initialData?.name ?? "")
  const [description, setDescription] = useState(draftPayload?.description ?? initialData?.description ?? "")
  const [statA, setStatA] = useState<StatKey>(draftPayload?.statA ?? initialData?.stat_a ?? "mig")
  const [statB, setStatB] = useState<StatKey>(draftPayload?.statB ?? initialData?.stat_b ?? "dex")
  const [moduleIds, setModuleIds] = useState<(string | null)[]>(seededModuleIds)
  const [moduleCatalogIds, setModuleCatalogIds] = useState<(string | null)[]>(seededModuleCatalogIds)
  const [restrictionIds, setRestrictionIds] = useState<string[]>(draftPayload?.restrictionIds ?? initialData?.restriction_ids ?? [])
  const [publish, setPublish] = useState(draftPayload?.publish ?? Boolean(isEditing && initialData?.created_by === ownerId && initialData?.status === "active"))
  const [invocationInheritStats, setInvocationInheritStats] = useState(draftPayload?.invocationInheritStats ?? Boolean(initialData?.invocation_inherit_stats))
  const [invocationInheritSkills, setInvocationInheritSkills] = useState(draftPayload?.invocationInheritSkills ?? Boolean(initialData?.invocation_inherit_skills))
  const [pickerIndex, setPickerIndex] = useState<number | null>(null)
  const [selectedModuleIndex, setSelectedModuleIndex] = useState<number | null>(null)
  const [detailed, setDetailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const ownedModuleById = useMemo(() => Object.fromEntries(ownedModules.map((module) => [module.id, module])), [ownedModules])
  const modules = useMemo<(Module | null)[]>(() => moduleIds.map((id, index) => {
    if (!id) return null
    const base = ownedModuleById[id] ?? allModules.find((module) => module.id === id) ?? null
    return base ? resolveModuleVariant(base, moduleCatalogIds[index] ?? null) : null
  }), [moduleIds, moduleCatalogIds, ownedModuleById, allModules])
  const ownedCatalogIdsByModule = useMemo(() => {
    const result: Record<string, (string | null)[]> = {}
    for (const row of ownedCharacterModules) {
      const sourceCatalogId = row.catalog_id
        ?? (row.source === "catalog" ? row.source_id ?? null : null)
      const sources = result[row.module_id] ?? (result[row.module_id] = [])
      if (sourceCatalogId) {
        if (!sources.includes(sourceCatalogId)) sources.push(sourceCatalogId)
      } else if (!sources.includes(null)) {
        // A null source denotes the character's base/Self Core copy.
        sources.push(null)
      }
    }
    return result
  }, [ownedCharacterModules])

  useEffect(() => {
    setModuleCatalogIds((current) => {
      let changed = false
      const next = current.map((catalogId, index) => {
        const moduleId = moduleIds[index]
        if (!moduleId) return catalogId
        const availableVersions = ownedCatalogIdsByModule[moduleId]
        if (!availableVersions?.length || availableVersions.includes(catalogId)) return catalogId

        const preferredOrigin = ownedModuleById[moduleId]?.origin_catalog_id ?? null
        const fallback = preferredOrigin && availableVersions.includes(preferredOrigin)
          ? preferredOrigin
          : availableVersions.find((id) => id !== null) ?? null
        changed = true
        return fallback
      })
      return changed ? next : current
    })
  }, [moduleIds, ownedCatalogIdsByModule, ownedModuleById])

  const restrictionById = useMemo(() => Object.fromEntries(ownedRestrictions.map((restriction) => [restriction.id, restriction])), [ownedRestrictions])
  const statRequirements = useMemo(() => getSkillStatRequirements(modules), [modules])
  const effectiveStatA = statRequirements[0] ?? statA
  const effectiveStatB = statRequirements[1] ?? statB
  const configuredTotalSlots = BASE_SLOT_COUNT + restrictionIds.reduce((sum, id) => sum + (restrictionById[id]?.slots_bonus ?? 0), 0)
  const hasUnavailableRestriction = restrictionIds.some((id) => !restrictionById[id])
  const totalSlots = initialData && hasUnavailableRestriction ? Math.max(configuredTotalSlots, initialData.slots) : configuredTotalSlots

  useEffect(() => {
    setModuleIds((current) => current.length === totalSlots
      ? current
      : current.length < totalSlots
        ? [...current, ...Array(totalSlots - current.length).fill(null)]
        : current.slice(0, totalSlots))
    setModuleCatalogIds((current) => current.length === totalSlots
      ? current
      : current.length < totalSlots
        ? [...current, ...Array(totalSlots - current.length).fill(null)]
        : current.slice(0, totalSlots))
  }, [totalSlots])

  const baseSPCost = modules.reduce((sum, module) => sum + (module?.tier ?? 0), 0)
  const totalSP = baseSPCost * getSkillSPMultiplier(restrictionIds, ownedRestrictions)
  const restrictionEP = restrictionIds.reduce((sum, id) => sum + (restrictionById[id]?.ep_cost ?? 0), 0)
  const totalEP = Math.round((restrictionEP + getSkillModuleEpCost(modules)) * 100) / 100
  const previousSP = isEditing ? previousSPCost : 0
  const spAfterSave = availableSP - (totalSP - previousSP)
  const gridSlots: GridSlot[] = useMemo(() => modules.map((module, index) => module ? ({
    id: `character-skill-slot-${index}`,
    skill_id: initialData?.id ?? "character-skill-draft",
    module_id: module.id,
    position: index,
    sp_cost: module.tier,
    catalog_id: moduleCatalogIds[index] ?? null,
    module,
  }) : null), [modules, moduleCatalogIds, initialData?.id])

  const selectedDetailModule = selectedModuleIndex === null
    ? null
    : (() => {
        const id = moduleIds[selectedModuleIndex]
        if (!id) return null
        const base = ownedModuleById[id] ?? allModules.find((module) => module.id === id) ?? null
        return base ? { ...base, source_catalog_id: moduleCatalogIds[selectedModuleIndex] ?? null } : null
      })()
  const ModuleDetailWithVersion = useMemo(() => function SelectedSkillModuleDetail({ item }: { item: Module }) {
    const ownedVersions = ownedCatalogIdsByModule[item.id] ?? []
    return <ModuleDetail item={item} availableCatalogIds={ownedVersions} onVariantChange={(catalogId) => {
      if (selectedModuleIndex === null) return
      setModuleCatalogIds((current) => {
        const next = [...current]
        next[selectedModuleIndex] = catalogId
        return next
      })
    }} />
  }, [selectedModuleIndex, ownedCatalogIdsByModule])

  const availableRestrictions = ownedRestrictions.filter((restriction) => !restrictionIds.includes(restriction.id))
  const canAddRestriction = restrictionIds.length < restrictionLimit && availableRestrictions.length > 0
  const ownedModuleIds = ownedModules.map((module) => module.id)
  const makePayload = (): CharacterSkillSavePayload => ({
    skillId,
    name: name.trim(),
    description,
    statA: effectiveStatA,
    statB: effectiveStatB,
    moduleIds: [...moduleIds],
    moduleCatalogIds: [...moduleCatalogIds],
    restrictionIds: [...restrictionIds],
    slots: totalSlots,
    baseSPCost,
    spCost: totalSP,
    epCost: totalEP,
    publish,
    invocationInheritStats,
    invocationInheritSkills,
  })

  const snapshot = useMemo(() => JSON.stringify({
    name, description, statA, statB, moduleIds, moduleCatalogIds, restrictionIds, publish, invocationInheritStats, invocationInheritSkills,
  }), [name, description, statA, statB, moduleIds, moduleCatalogIds, restrictionIds, publish, invocationInheritStats, invocationInheritSkills])
  const lastPersistedRef = useRef(snapshot)
  const latestSnapshotRef = useRef(snapshot)
  const latestPayloadRef = useRef(makePayload())
  const saveCompletedRef = useRef(false)
  useEffect(() => {
    latestSnapshotRef.current = snapshot
    latestPayloadRef.current = makePayload()
  }, [snapshot])

  // Dismissing the editor by clicking outside or pressing Escape preserves the
  // current form as a draft. Explicit Cancel/X suppresses this cleanup save.
  useEffect(() => () => {
    if (saveCompletedRef.current || latestSnapshotRef.current === lastPersistedRef.current) return
    const payload = latestPayloadRef.current
    // Any changed field is worth preserving, including a stat/restriction choice
    // made before the user has entered a name or selected a module.
    void Promise.resolve(onAutoDraftSave?.(payload)).catch((draftError) => console.error("Could not save character skill draft", draftError))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleCancel = () => {
    if (saving || deleting) return
    // Explicit cancellation discards only this editing session. If this editor
    // was opened from a saved draft, that prior draft remains unchanged.
    saveCompletedRef.current = true
    onClose()
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving && !deleting && pickerIndex === null && selectedModuleIndex === null) onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClose, saving, deleting, pickerIndex, selectedModuleIndex])

  const setModuleAt = (index: number, module: Module) => {
    const candidate = modules.map((current, currentIndex) => currentIndex === index ? module : current)
    if (getSkillStatRequirements(candidate).length > 2) {
      setError(`Incompatible module: ${module.name} would add a third different stat requirement.`)
      return
    }
    setError(null)
    setModuleIds((current) => {
      const next = [...current]
      next[index] = module.id
      return next
    })
    setModuleCatalogIds((current) => { const next = [...current]; next[index] = module.source_catalog_id ?? null; return next })
  }

  const removeModule = (index: number) => {
    setModuleIds((current) => { const next = [...current]; next[index] = null; return next })
    setModuleCatalogIds((current) => { const next = [...current]; next[index] = null; return next })
  }

  const moveModule = (from: number, to: number) => {
    setModuleIds((current) => { const next = [...current]; const [moved] = next.splice(from, 1); next.splice(to, 0, moved); return next })
    setModuleCatalogIds((current) => { const next = [...current]; const [moved] = next.splice(from, 1); next.splice(to, 0, moved); return next })
  }

  const addRestriction = (id: string) => {
    if (!id || restrictionIds.includes(id) || restrictionIds.length >= restrictionLimit) return
    setRestrictionIds((current) => [...current, id])
  }
  const removeRestriction = (id: string) => setRestrictionIds((current) => current.filter((entry) => entry !== id))

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!name.trim()) return setError("A skill name is required.")
    if (moduleIds.every((id) => !id)) return setError("Add at least one module to the skill.")
    if (statRequirements.length > 2) return setError("This skill contains more than two different stat requirements.")
    if (moduleIds.some((id) => id && !ownedModuleById[id])) return setError("A selected module is not in this character's Self Core.")
    if (restrictionIds.length > restrictionLimit) return setError("Masoquista is required to use two skill restrictions. Remove one restriction or acquire Masoquista.")
    if (restrictionIds.some((id) => !restrictionById[id])) return setError("A selected restriction is not in this character's Self Core.")
    if (spAfterSave < 0) return setError(`Not enough SP. This skill costs ${totalSP} SP; ${availableSP} SP is available.`)

    setSaving(true)
    setError(null)
    saveCompletedRef.current = true
    try {
      await onSave(makePayload())
      lastPersistedRef.current = latestSnapshotRef.current
    } catch (saveError) {
      saveCompletedRef.current = false
      setError(saveError instanceof Error ? saveError.message : "The skill could not be saved.")
    } finally { setSaving(false) }
  }

  const handleDelete = async () => {
    if (!onDelete || deleting || saving) return
    setDeleting(true)
    setError(null)
    saveCompletedRef.current = true
    try { await onDelete() }
    catch (deleteError) {
      saveCompletedRef.current = false
      setError(deleteError instanceof Error ? deleteError.message : "The skill could not be removed.")
    } finally { setDeleting(false) }
  }

  const dialog = (
    <div className="character-skill-editor-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !saving && !deleting && pickerIndex === null && selectedModuleIndex === null) onClose()
    }}>
      <section className="character-skill-editor-modal" role="dialog" aria-modal="true" aria-labelledby="character-skill-editor-title">
        <header className="character-skill-editor-header">
          <div><span className="character-section-eyebrow">Character skills</span><h2 id="character-skill-editor-title">{isEditing ? "Edit skill" : "Create skill"}</h2></div>
          <button type="button" className="character-skill-modal-close" onClick={handleCancel} disabled={saving || deleting} aria-label="Close">×</button>
        </header>

        <form className="character-skill-editor-form" onSubmit={handleSubmit}>
          <div className="skill-editor">
            <header className="skill-editor-header">
              <SkillTypeIcon modules={modules} />
              <input type="text" className="skill-editor-name" placeholder="Skill name" value={name} onChange={(event) => setName(event.target.value)} maxLength={100} />
              <span className="skill-editor-cost-pill">{totalSP} SP</span>
            </header>
            {error && <div className="skill-editor-error" role="alert">{error}</div>}

            <div className="skill-editor-meta-row">
              <div className="skill-editor-stats">
                <select value={effectiveStatA} onChange={(event) => setStatA(event.target.value as StatKey)} className="skill-editor-stat-select" disabled={statRequirements.length >= 1} aria-label="First skill stat">{PRIMARY_STATS.map((stat) => <option key={stat} value={stat}>{STAT_LABELS[stat]}</option>)}</select>
                <span className="skill-editor-plus">+</span>
                <select value={effectiveStatB} onChange={(event) => setStatB(event.target.value as StatKey)} className="skill-editor-stat-select" disabled={statRequirements.length >= 2} aria-label="Second skill stat">{PRIMARY_STATS.map((stat) => <option key={stat} value={stat}>{STAT_LABELS[stat]}</option>)}</select>
              </div>
              {totalEP !== 0 && <div className="skill-editor-ep-chip"><BatteryIcon fill={1} size={14} /><span>{totalEP} EP</span></div>}
              <div className="skill-editor-restrictions">
                {restrictionIds.map((id) => {
                  const restriction = restrictionById[id]
                  return <span className={`skill-editor-restriction${restriction ? "" : " is-unavailable-restriction"}`} key={id}>{restriction?.name ?? "Restriction no longer in Self Core"}<button type="button" className="skill-editor-restriction-remove" onClick={() => removeRestriction(id)} aria-label={`Remove ${restriction?.name ?? "unavailable restriction"}`}>×</button></span>
                })}
                {canAddRestriction && <select className="skill-editor-stat-select skill-editor-restriction-add" value="" onChange={(event) => addRestriction(event.target.value)}><option value="">+ Restriction</option>{availableRestrictions.map((restriction) => <option key={restriction.id} value={restriction.id}>{restriction.name}</option>)}</select>}
              </div>
            </div>

            {modules.some((module) => module?.module_type === "range" && module.range_type === "invocation" && module.invocation_npc_id) && (
              <section className="skill-editor-invocation-options" aria-label="Invocation inheritance">
                <span className="skill-editor-row-label">Invocation inheritance</span>
                <label><input type="checkbox" checked={invocationInheritStats} onChange={(event) => setInvocationInheritStats(event.target.checked)} /><span>Inherit stats from this skill</span></label>
                <label><input type="checkbox" checked={invocationInheritSkills} onChange={(event) => setInvocationInheritSkills(event.target.checked)} /><span>Inherit skills from this skill</span></label>
              </section>
            )}

            <section className="skill-editor-slots-section">
              <div className="skill-editor-slots-header"><span className="skill-editor-row-label">Modules</span><button type="button" className="skill-editor-view-toggle" onClick={() => setDetailed((value) => !value)}>{detailed ? "Compact view" : "Detailed view"}</button></div>
              {detailed ? <SlotListView slots={gridSlots} versionLabelMode="selected" onModuleClick={(_, index) => setSelectedModuleIndex(index)} /> : <SlotGrid slots={gridSlots} mode="edit" colorlessIcons={false} iconSize={64} onSlotClick={(index) => setPickerIndex(index)} onSlotRemove={removeModule} onSlotDrop={moveModule} />}
            </section>

            <section className="skill-editor-desc-section"><span className="skill-editor-row-label">Description</span><textarea className="skill-editor-textarea" value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Describe the skill…" rows={4} /></section>
          </div>

          <footer className="character-skill-editor-footer">
            <label className="character-skill-publish-control"><input type="checkbox" checked={publish} onChange={(event) => setPublish(event.target.checked)} /><span><strong>Publish this skill</strong><small>Published skills become visible in the public Compendium.</small></span></label>
            <div className="character-skill-editor-actions">
              {onDelete && <button type="button" className="character-skill-delete-button" onClick={() => void handleDelete()} disabled={saving || deleting}>{deleting ? "Removing…" : "Remove skill"}</button>}
              <button type="button" className="character-skill-cancel-button" onClick={handleCancel} disabled={saving || deleting}>Cancel</button>
              <button type="submit" className="skill-editor-save" disabled={saving || deleting || spAfterSave < 0}>{saving ? "Saving…" : `Save · ${totalSP} SP`}</button>
            </div>
          </footer>
        </form>
      </section>

      <ContentDetailModal item={selectedDetailModule} DetailView={ModuleDetailWithVersion} onClose={() => setSelectedModuleIndex(null)} />

      {pickerIndex !== null && <ModulePickerModal
        availableModules={ownedModules}
        additionalModules={allModules}
        ownedModuleIds={ownedModuleIds}
        showUnownedToggle
        onPick={(module) => { setModuleAt(pickerIndex, module); setPickerIndex(null) }}
        onClose={() => setPickerIndex(null)}
        selectedIds={moduleIds.filter((id): id is string => Boolean(id))}
        ownedCatalogIdsByModule={ownedCatalogIdsByModule}
        sortMode="type"
      />}
    </div>
  )

  return createPortal(dialog, document.body)
}
