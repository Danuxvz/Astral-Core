import { useEffect, useMemo, useRef, useState } from "react"
import type { Job, Perk, PerkType, PerkDraftPayload } from "../../../../types/Types"
import { useSession } from "../../../../db/useSession"
import { useCatalogStore } from "../../../../db/store/CatalogStore"
import { useAdminModeStore } from "../../../../db/store/AdminModeStore"
import { getCreatorIdentity } from "../../../../services/CreatorService"
import { savePerk, deletePerk } from "../../../../services/PerkService"
import { fetchJobs, fetchUserJobs } from "../../../../services/JobService"
import { resolveDraftUserId, clearDraftForOrigin } from "../../../../services/DraftService"
import TierSelector from "../../../ui/TierSelector"
import RichTextEditor from "../../../ui/RichTextEditor"
import IconUploader from "../../../ui/IconUploader"
import Tag from "../../../ui/Tag"
import { TagPickerModal } from "../../../ui/RichTextModals"
import "../../../styles/PerkEditor.scss"

interface PerkEditorProps {
  initialData?: Perk
  draftPayload?: PerkDraftPayload
  originId: string | null
  onSaved: (id: string) => void
  onDeleted: (id: string) => void
  onDraftSave: (payload: PerkDraftPayload, originId: string | null) => void
  onDraftClear: (originId: string | null) => void
}

const TYPE_LABELS: Record<PerkType, string> = {
  Perk: "Perk",
  Restricción: "Restricción",
}

const CORE_SORT_PRIORITY = ["Desventaja", "Origen"]

function sortCores<T extends { name: string }>(cores: T[]): T[] {
  return [...cores].sort((a, b) => {
    const ai = CORE_SORT_PRIORITY.indexOf(a.name)
    const bi = CORE_SORT_PRIORITY.indexOf(b.name)
    if (ai !== -1 && bi !== -1) return ai - bi
    if (ai !== -1) return -1
    if (bi !== -1) return 1
    return a.name.localeCompare(b.name)
  })
}

function normalizePerkType(raw: unknown): PerkType {
  return raw === "Restricción" ? "Restricción" : "Perk"
}

export default function PerkEditor({
  initialData,
  draftPayload,
  originId,
  onSaved,
  onDeleted,
  onDraftSave,
  onDraftClear,
}: PerkEditorProps) {
  const { session } = useSession()
  const adminMode = useAdminModeStore((s) => s.adminMode)
  const identity = useMemo(() => getCreatorIdentity(session, adminMode), [session, adminMode])

  const seeded = useMemo(() => {
    if (draftPayload) {
      const raw = draftPayload as Partial<PerkDraftPayload> & { perkType?: unknown }
      return {
        perkId: raw.perkId ?? crypto.randomUUID(),
        name: raw.name ?? "",
        description: raw.description ?? "",
        tier: typeof raw.tier === "number" ? raw.tier : 1,
        perkType: normalizePerkType(raw.perkType),
        icon: raw.icon ?? "",
        astralCoreId: raw.astralCoreId ?? null,
        tags: Array.isArray(raw.tags) ? raw.tags : [],
        hasSlotBonus: raw.hasSlotBonus ?? false,
        slotsBonus: typeof raw.slotsBonus === "string" ? raw.slotsBonus : "",
        grantedJobId: raw.grantedJobId ?? null,
        moduleSlotsTarget: raw.moduleSlotsTarget ?? null,
        moduleSlotsBonus: typeof raw.moduleSlotsBonus === "string" ? raw.moduleSlotsBonus : "1",
        isPublished: raw.isPublished ?? true,
      }
    }
    if (initialData) {
      const isRestriction = initialData.perk_type === "Restricción"
      const slotNum = initialData.slots_bonus
      const hasSlotValue = slotNum !== undefined && slotNum !== null && slotNum !== 0
      return {
        perkId: initialData.id,
        name: initialData.name ?? "",
        description: initialData.description ?? "",
        tier: initialData.tier ?? 1,
        perkType: normalizePerkType(initialData.perk_type),
        icon: initialData.icon ?? "",
        astralCoreId: initialData.astral_core_id ?? null,
        tags: Array.isArray(initialData.tags) ? initialData.tags : [],
        hasSlotBonus: isRestriction ? true : hasSlotValue,
        slotsBonus: hasSlotValue ? String(slotNum) : "",
        grantedJobId: initialData.granted_job_id ?? null,
        moduleSlotsTarget: initialData.module_slots_target ?? null,
        moduleSlotsBonus: initialData.module_slots_bonus != null ? String(initialData.module_slots_bonus) : "1",
        isPublished: initialData.status !== "hidden",
      }
    }
    return {
      perkId: crypto.randomUUID(),
      name: "",
      description: "",
      tier: 1,
      perkType: "Perk" as PerkType,
      icon: "",
      astralCoreId: null as string | null,
      tags: [] as string[],
      hasSlotBonus: false,
      slotsBonus: "",
      grantedJobId: null as string | null,
      moduleSlotsTarget: null as string | null,
      moduleSlotsBonus: "1",
      isPublished: true,
    }
  }, [initialData, draftPayload])

  const [perkId] = useState(seeded.perkId)
  const [name, setName] = useState(seeded.name)
  const [description, setDescription] = useState(seeded.description)
  const [tier, setTier] = useState(seeded.tier)
  const [perkType, setPerkType] = useState<PerkType>(seeded.perkType)
  const [icon, setIcon] = useState(seeded.icon)
  const [astralCoreId, setAstralCoreId] = useState<string | null>(seeded.astralCoreId)
  const [tags, setTags] = useState<string[]>(seeded.tags)
  const [hasSlotBonus, setHasSlotBonus] = useState(seeded.hasSlotBonus)
  const [slotsBonus, setSlotsBonus] = useState(seeded.slotsBonus)
  const [grantedJobId, setGrantedJobId] = useState<string | null>(seeded.grantedJobId)
  const [moduleSlotsTarget, setModuleSlotsTarget] = useState<string | null>(seeded.moduleSlotsTarget)
  const [moduleSlotsBonus, setModuleSlotsBonus] = useState(seeded.moduleSlotsBonus)
  const [isPublished, setIsPublished] = useState(seeded.isPublished)

  const [showTagPicker, setShowTagPicker] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [jobOptions, setJobOptions] = useState<Job[]>([])

  const catalogLoaded = useCatalogStore((s) => s.loaded)
  const loadCatalogs = useCatalogStore((s) => s.loadCatalogs)
  const astralCores = useCatalogStore((s) => s.astralCores)

  useEffect(() => {
    if (!catalogLoaded) void loadCatalogs()
  }, [catalogLoaded, loadCatalogs])

  useEffect(() => {
    let cancelled = false
    void Promise.all([
      fetchJobs(),
      identity.created_by ? fetchUserJobs(identity.created_by) : Promise.resolve([]),
    ]).then(([publicJobs, ownJobs]) => {
      if (!cancelled) setJobOptions([...new Map([...publicJobs, ...ownJobs].map((job) => [job.id, job])).values()])
    }).catch((jobError) => console.error("Failed to load perk job options", jobError))
    return () => { cancelled = true }
  }, [identity.created_by])

  const sortedCores = useMemo(() => sortCores(astralCores), [astralCores])
  const handleSetType = (type: PerkType) => {
    setPerkType(type)
    if (type === "Perk" && !hasSlotBonus && slotsBonus.trim() !== "") setHasSlotBonus(true)
  }
  const addTag = (slug: string) => {
    if (!tags.includes(slug)) setTags([...tags, slug])
  }
  const removeTag = (slug: string) => setTags(tags.filter((tag) => tag !== slug))

  const stateSnapshot = useMemo(() => JSON.stringify({
    name, description, tier, perkType, icon, astralCoreId, tags,
    hasSlotBonus, slotsBonus, grantedJobId, moduleSlotsTarget, moduleSlotsBonus, isPublished,
  }), [name, description, tier, perkType, icon, astralCoreId, tags, hasSlotBonus, slotsBonus, grantedJobId, moduleSlotsTarget, moduleSlotsBonus, isPublished])

  const lastPersistedRef = useRef(stateSnapshot)
  const latestStateRef = useRef<PerkDraftPayload>({
    perkId, name, description, tier, perkType, icon, astralCoreId, tags,
    hasSlotBonus, slotsBonus, grantedJobId, moduleSlotsTarget, moduleSlotsBonus, isPublished,
  })

  useEffect(() => {
    latestStateRef.current = {
      perkId, name, description, tier, perkType, icon, astralCoreId, tags,
      hasSlotBonus, slotsBonus, grantedJobId, moduleSlotsTarget, moduleSlotsBonus, isPublished,
    }
  }, [perkId, name, description, tier, perkType, icon, astralCoreId, tags, hasSlotBonus, slotsBonus, grantedJobId, moduleSlotsTarget, moduleSlotsBonus, isPublished])

  useEffect(() => {
    return () => {
      const current = latestStateRef.current
      const snapshot = JSON.stringify({
        name: current.name, description: current.description, tier: current.tier,
        perkType: current.perkType, icon: current.icon, astralCoreId: current.astralCoreId,
        tags: current.tags, hasSlotBonus: current.hasSlotBonus, slotsBonus: current.slotsBonus,
        grantedJobId: current.grantedJobId, moduleSlotsTarget: current.moduleSlotsTarget,
        moduleSlotsBonus: current.moduleSlotsBonus, isPublished: current.isPublished,
      })
      if (snapshot === lastPersistedRef.current) return
      if (!current.name.trim() && !current.description.trim()) return
      onDraftSave(current, originId)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function handleSave() {
    if (!name.trim()) {
      setError("El nombre es obligatorio.")
      return
    }

    const isRestriction = perkType === "Restricción"
    const willHaveSlots = isRestriction || hasSlotBonus
    let parsedSlots: number | null = null
    if (willHaveSlots) {
      const trimmed = slotsBonus.trim()
      if (trimmed === "") {
        setError(isRestriction ? "Indica cuántos espacios otorga la restricción." : "Indica cuántos espacios otorga el perk.")
        return
      }
      const amount = Number(trimmed)
      if (!Number.isInteger(amount)) {
        setError("Los espacios deben ser un número entero.")
        return
      }
      parsedSlots = amount
    }

    let parsedModuleSlotsBonus: number | null = null
    if (moduleSlotsTarget) {
      const amount = Number(moduleSlotsBonus)
      if (!Number.isInteger(amount) || amount <= 0) {
        setError("El bonus de espacios debe ser un entero positivo.")
        return
      }
      parsedModuleSlotsBonus = amount
    }

    setSaving(true)
    setError(null)
    try {
      await savePerk({
        id: perkId,
        created_by: identity.created_by,
        creator_tag: identity.creator_tag,
        name: name.trim(),
        description,
        tier,
        perk_type: perkType,
        icon,
        tags,
        astral_core_id: astralCoreId,
        slots_bonus: parsedSlots,
        granted_job_id: isRestriction ? null : grantedJobId,
        module_slots_target: isRestriction ? null : moduleSlotsTarget,
        module_slots_bonus: isRestriction ? null : parsedModuleSlotsBonus,
        status: isPublished ? "active" : "hidden",
      })
      await clearDraftForOrigin("perk", resolveDraftUserId(session), originId)
      lastPersistedRef.current = stateSnapshot
      onDraftClear(originId)
      onSaved(perkId)
    } catch (err) {
      console.error("Save failed", err)
      setError("Error al guardar. Inténtalo de nuevo.")
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete() {
    try {
      await deletePerk(perkId)
      onDeleted(perkId)
    } catch (err) {
      console.error("Delete failed", err)
      setError("Error al eliminar.")
    }
  }

  const isRestriction = perkType === "Restricción"
  const safeTags = Array.isArray(tags) ? tags : []

  return (
    <div className="perk-editor">
      <header className="perk-editor-header">
        <IconUploader value={icon} onChange={setIcon} size={48} />
        <input type="text" className="perk-editor-name" placeholder="Nombre del perk" value={name} onChange={(e) => setName(e.target.value)} />
        <TierSelector value={tier} onChange={setTier} />
      </header>

      {error && <div className="perk-editor-error">{error}</div>}

      <div className="perk-editor-type-row">
        <span className="perk-editor-label">Tipo</span>
        <div className="perk-editor-type-group">
          {(["Perk", "Restricción"] as PerkType[]).map((type) => (
            <button key={type} type="button" className={`perk-editor-type-btn${perkType === type ? " is-active" : ""}`} onClick={() => handleSetType(type)}>{TYPE_LABELS[type]}</button>
          ))}
        </div>

        {!isRestriction && (
          <>
            <label className="perk-editor-checkbox perk-editor-slot-toggle">
              <input type="checkbox" checked={hasSlotBonus} onChange={(e) => setHasSlotBonus(e.target.checked)} />
              <span>Incluye espacios de módulo</span>
            </label>
            {hasSlotBonus && <input type="number" step="1" value={slotsBonus} onChange={(e) => setSlotsBonus(e.target.value)} placeholder="1" className="perk-editor-slot-input" aria-label="Cantidad de espacios" />}
          </>
        )}

        {isRestriction && (
          <label className="perk-editor-restriction-slots">
            <span>Espacios:</span>
            <input type="number" step="1" value={slotsBonus} onChange={(e) => setSlotsBonus(e.target.value)} placeholder="2" className="perk-editor-slot-input" aria-label="Cantidad de espacios" />
          </label>
        )}
      </div>

      <div className="perk-editor-fields">
        <label className="perk-editor-field">
          <span>Astral Core</span>
          <select value={astralCoreId ?? ""} onChange={(e) => setAstralCoreId(e.target.value || null)}>
            {sortedCores.filter((core) => core.name === "Desventaja").map((core) => <option key={core.id} value={core.id}>{core.name}</option>)}
            <option value="">— Sin Astral Core —</option>
            {sortedCores.filter((core) => core.name !== "Desventaja").map((core) => <option key={core.id} value={core.id}>{core.name}</option>)}
          </select>
        </label>

        {!isRestriction && (
          <label className="perk-editor-field">
            <span>Job granted while this perk is owned</span>
            <select value={grantedJobId ?? ""} onChange={(event) => setGrantedJobId(event.target.value || null)}>
              <option value="">— No job —</option>
              {jobOptions.map((job) => <option key={job.id} value={job.id}>{job.name}</option>)}
            </select>
          </label>
        )}

        {!isRestriction && (
          <label className="perk-editor-field">
            <span>Bonus module slots for</span>
            <select value={moduleSlotsTarget ?? ""} onChange={(event) => setModuleSlotsTarget(event.target.value || null)}>
              <option value="">— No slot bonus —</option>
              <option value="transformacion">Transformación</option>
              <option value="gimmick">Gimmick</option>
              <option value="scope">Scope</option>
            </select>
            {moduleSlotsTarget && <input type="number" min="1" step="1" value={moduleSlotsBonus} onChange={(event) => setModuleSlotsBonus(event.target.value)} className="perk-editor-slot-input" aria-label="Bonus module slots" />}
          </label>
        )}
      </div>

      <div className="perk-editor-tags">
        <span className="perk-editor-label">Etiquetas</span>
        <div className="perk-editor-tag-list">
          {safeTags.map((slug) => (
            <span key={slug} className="perk-editor-tag-pill">
              <Tag slug={slug} nonInteractive />
              <button type="button" className="perk-editor-tag-remove" onClick={() => removeTag(slug)} aria-label={`Quitar ${slug}`}>×</button>
            </span>
          ))}
          <button type="button" className="perk-editor-tag-add" onClick={() => setShowTagPicker(true)}>+ Etiqueta</button>
        </div>
      </div>

      <div className="perk-editor-desc">
        <span className="perk-editor-label">Descripción</span>
        <RichTextEditor value={description} onChange={setDescription} placeholder="Describe el perk…" minHeight={120} />
      </div>

      <footer className="perk-editor-footer">
        <label className="perk-editor-publish">
          <input type="checkbox" checked={isPublished} onChange={(e) => setIsPublished(e.target.checked)} />
          <span>Publicar en el catálogo</span>
        </label>
        {initialData && <button type="button" className="perk-editor-delete" onClick={() => setConfirmDelete(true)}>Eliminar</button>}
        <button type="button" className="perk-editor-save" onClick={handleSave} disabled={saving}>{saving ? "Saving…" : "Save"}</button>
      </footer>

      {showTagPicker && <TagPickerModal onPick={(slug) => { addTag(slug); setShowTagPicker(false) }} onClose={() => setShowTagPicker(false)} />}

      {confirmDelete && (
        <div className="perk-editor-confirm-backdrop">
          <div className="perk-editor-confirm">
            <p>¿Eliminar "{name}"?</p>
            <div className="perk-editor-confirm-btns">
              <button onClick={() => setConfirmDelete(false)}>Cancelar</button>
              <button className="perk-editor-confirm-danger" onClick={handleDelete}>Eliminar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
