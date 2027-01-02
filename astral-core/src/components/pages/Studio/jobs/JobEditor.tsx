import { useEffect, useMemo, useRef, useState } from "react"
import type { Job, JobDraftPayload } from "../../../../types/Types"
import { JOB_EFFECT_PRESETS } from "../../../../types/core/Job"
import { useSession } from "../../../../db/useSession"
import { useCatalogStore } from "../../../../db/store/CatalogStore"
import { useAdminModeStore } from "../../../../db/store/AdminModeStore"
import { getCreatorIdentity } from "../../../../services/CreatorService"
import { saveJob, deleteJob } from "../../../../services/JobService"
import { resolveDraftUserId, clearDraftForOrigin } from "../../../../services/DraftService"
import RichTextEditor from "../../../ui/RichTextEditor"
import "../../../styles/JobEditor.scss"

function numericInputText(value: unknown): string {
  const parsed = Number(value ?? 0)
  return Number.isFinite(parsed) && parsed > 0 ? String(parsed) : ""
}

function sanitizeNonNegativeDecimal(value: string): string {
  const cleaned = value.replace(/[^0-9.]/g, "")
  const [whole, ...decimalParts] = cleaned.split(".")
  return decimalParts.length > 0 ? `${whole}.${decimalParts.join("")}` : whole
}

function numericInputValue(value: string): number {
  if (!value.trim() || value === ".") return 0
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0
}

interface JobEditorProps {
  initialData?: Job
  draftPayload?: JobDraftPayload
  originId: string | null
  onSaved: (id: string) => void
  onDeleted: (id: string) => void
  onDraftSave: (payload: JobDraftPayload, originId: string | null) => void
  onDraftClear: (originId: string | null) => void
  embedded?: boolean
}

export default function JobEditor({ initialData, draftPayload, originId, onSaved, onDeleted, onDraftSave, onDraftClear, embedded = false }: JobEditorProps) {
  const { session } = useSession()
  const adminMode = useAdminModeStore((s) => s.adminMode)
  const identity = useMemo(() => getCreatorIdentity(session, adminMode), [session, adminMode])
  const seeded = useMemo(() => {
    if (draftPayload) return { jobId: draftPayload.jobId, name: draftPayload.name, description: draftPayload.description, effects: draftPayload.effects, expertEffect: draftPayload.expertEffect ?? "", expert: draftPayload.expert, catalogId: draftPayload.catalogId, rpMerit: numericInputText(draftPayload.rpMerit), rpCost: numericInputText(draftPayload.rpCost), isPublished: draftPayload.isPublished }
    if (initialData) return { jobId: initialData.id, name: initialData.name, description: initialData.description, effects: initialData.effects, expertEffect: initialData.expert_effect ?? "", expert: initialData.expert, catalogId: initialData.catalog_id ?? null, rpMerit: numericInputText(initialData.rp_merit), rpCost: numericInputText(initialData.rp_cost), isPublished: initialData.status !== "hidden" }
    return { jobId: crypto.randomUUID(), name: "", description: "", effects: "", expertEffect: "", expert: false, catalogId: null as string | null, rpMerit: "", rpCost: "", isPublished: true }
  }, [initialData, draftPayload])
  const [jobId] = useState(seeded.jobId)
  const [name, setName] = useState(seeded.name)
  const [description, setDescription] = useState(seeded.description)
  const [effects, setEffects] = useState(seeded.effects)
  const [expertEffect, setExpertEffect] = useState(seeded.expertEffect)
  const [expert, setExpert] = useState(seeded.expert)
  const [catalogId, setCatalogId] = useState<string | null>(seeded.catalogId)
  const [rpMerit, setRpMerit] = useState<string>(seeded.rpMerit)
  const [rpCost, setRpCost] = useState<string>(seeded.rpCost)
  const [isPublished, setIsPublished] = useState(seeded.isPublished)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const initialEffectIsPreset = JOB_EFFECT_PRESETS.some((preset) => preset === seeded.effects)
  const [effectMode, setEffectMode] = useState(!seeded.effects ? "" : initialEffectIsPreset ? seeded.effects : "custom")
  const catalogLoaded = useCatalogStore((s) => s.loaded)
  const loadCatalogs = useCatalogStore((s) => s.loadCatalogs)
  const catalogs = useCatalogStore((s) => s.catalogs)
  useEffect(() => { if (!catalogLoaded) void loadCatalogs() }, [catalogLoaded, loadCatalogs])
  const rpMeritValue = numericInputValue(rpMerit)
  const rpCostValue = numericInputValue(rpCost)
  const stateSnapshot = useMemo(() => JSON.stringify({ name, description, effects, expertEffect, expert, catalogId, rpMerit: rpMeritValue, rpCost: rpCostValue, isPublished }), [name, description, effects, expertEffect, expert, catalogId, rpMeritValue, rpCostValue, isPublished])
  const lastPersistedRef = useRef(stateSnapshot)
  const latestStateRef = useRef<JobDraftPayload>({ jobId, name, description, effects, expertEffect, expert, catalogId, rpMerit: rpMeritValue, rpCost: rpCostValue, isPublished })
  useEffect(() => { latestStateRef.current = { jobId, name, description, effects, expertEffect, expert, catalogId, rpMerit: rpMeritValue, rpCost: rpCostValue, isPublished } }, [jobId, name, description, effects, expertEffect, expert, catalogId, rpMeritValue, rpCostValue, isPublished])
  useEffect(() => {
    if (embedded) return
    return () => {
      const payload = latestStateRef.current
      const snapshot = JSON.stringify({ name: payload.name, description: payload.description, effects: payload.effects, expertEffect: payload.expertEffect, expert: payload.expert, catalogId: payload.catalogId, rpMerit: payload.rpMerit ?? 0, rpCost: payload.rpCost ?? 0, isPublished: payload.isPublished })
      if (snapshot === lastPersistedRef.current) return
      if (payload.name.trim() || payload.description.trim() || payload.effects.trim() || Number(payload.rpMerit ?? 0) > 0 || Number(payload.rpCost ?? 0) > 0) onDraftSave(payload, originId)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  async function handleSave() {
    if (!name.trim()) { setError("El nombre es obligatorio."); return }
    if (!effectMode || !effects.trim()) { setError("Selecciona un efecto o escribe uno personalizado."); return }
    if (expert && !expertEffect.trim()) { setError("Añade el efecto experto o desactiva la opción Experto."); return }
    setSaving(true); setError(null)
    try {
      await saveJob({ id: jobId, created_by: identity.created_by, creator_tag: identity.creator_tag, name: name.trim(), description, effects, expert_effect: expert ? expertEffect : null, expert, catalog_id: catalogId, rp_merit: rpMeritValue, rp_cost: rpCostValue, status: isPublished ? "active" : "hidden" })
      if (!embedded) { await clearDraftForOrigin("job", resolveDraftUserId(session), originId); lastPersistedRef.current = stateSnapshot; onDraftClear(originId) }
      onSaved(jobId)
    } catch (err) { console.error("Save failed", err); setError("Error al guardar. Inténtalo de nuevo.") }
    finally { setSaving(false) }
  }
  async function handleDelete() { try { await deleteJob(jobId); onDeleted(jobId) } catch (err) { console.error("Delete failed", err); setError("Error al eliminar.") } }
  const handleEffectModeChange = (value: string) => { setEffectMode(value); if (value) setEffects(value) }
  const toggleCustomEffect = () => {
    if (effectMode === "custom") { const preset = JOB_EFFECT_PRESETS.find((entry) => entry === effects) ?? JOB_EFFECT_PRESETS[0] ?? ""; setEffectMode(preset); setEffects(preset) }
    else { setEffectMode("custom"); if (JOB_EFFECT_PRESETS.some((preset) => preset === effects)) setEffects("") }
  }
  return <div className="job-editor">
    <header className="job-editor-header"><input type="text" className="job-editor-name" placeholder="Nombre del oficio" value={name} onChange={(event) => setName(event.target.value)} /></header>
    {error && <div className="job-editor-error" role="alert">{error}</div>}
    <div className="job-editor-fields">
      <label className="job-editor-field"><span>Constelación</span><select value={catalogId ?? ""} onChange={(event) => setCatalogId(event.target.value || null)}><option value="">— Sin constelación —</option>{catalogs.map((catalog) => <option key={catalog.id} value={catalog.id}>{catalog.name}</option>)}</select></label>
      <label className="job-editor-checkbox"><input type="checkbox" checked={expert} onChange={(event) => setExpert(event.target.checked)} /><span>Experto</span></label>
    </div>
    <div className="job-editor-desc"><span className="job-editor-label">Descripción</span><RichTextEditor value={description} onChange={setDescription} placeholder="Describe el oficio…" minHeight={100} />
      <div className="job-editor-rp-fields">
        <label><span>RP Merit</span><input type="text" inputMode="decimal" pattern="[0-9]*[.]?[0-9]*" value={rpMerit} onChange={(event) => setRpMerit(sanitizeNonNegativeDecimal(event.target.value))} /></label>
        <label><span>RP Cost</span><input type="text" inputMode="decimal" pattern="[0-9]*[.]?[0-9]*" value={rpCost} onChange={(event) => setRpCost(sanitizeNonNegativeDecimal(event.target.value))} /></label>
      </div>
    </div>
    <div className="job-editor-desc">
      <label className="job-editor-label" htmlFor="job-effect-preset">Efecto</label>
      <div className="job-editor-effect-row">
        <button type="button" className={`job-editor-custom-toggle${effectMode === "custom" ? " is-active" : ""}`} onClick={toggleCustomEffect} aria-label={effectMode === "custom" ? "Use preset effect" : "Write a custom effect"} title={effectMode === "custom" ? "Use preset effect" : "Write a custom effect"}><span aria-hidden="true">⇄</span></button>
        {effectMode === "custom" ? <div className="job-editor-effect-editor"><RichTextEditor value={effects} onChange={setEffects} placeholder="Escribe el efecto del oficio…" minHeight={100} /></div> : <select id="job-effect-preset" className="job-editor-effect-select" value={effectMode} onChange={(event) => handleEffectModeChange(event.target.value)}><option value="">Selecciona un efecto…</option>{JOB_EFFECT_PRESETS.map((preset) => <option key={preset} value={preset}>{preset}</option>)}</select>}
      </div>
    </div>
    {expert && <div className="job-editor-desc"><span className="job-editor-label">Efecto experto adicional</span><RichTextEditor value={expertEffect} onChange={setExpertEffect} placeholder="Describe el efecto adicional para la versión experta…" minHeight={100} /></div>}
    <footer className="job-editor-footer"><label className="job-editor-publish"><input type="checkbox" checked={isPublished} onChange={(event) => setIsPublished(event.target.checked)} /><span>Publicar en el catálogo</span></label>{initialData && <button type="button" className="job-editor-delete" onClick={() => setConfirmDelete(true)}>Eliminar</button>}<button type="button" className="job-editor-save" onClick={handleSave} disabled={saving}>{saving ? "Saving…" : "Save"}</button></footer>
    {confirmDelete && <div className="job-editor-confirm-backdrop"><div className="job-editor-confirm"><p>¿Eliminar "{name}"?</p><div className="job-editor-confirm-btns"><button type="button" onClick={() => setConfirmDelete(false)}>Cancelar</button><button type="button" className="job-editor-confirm-danger" onClick={handleDelete}>Eliminar</button></div></div></div>}
  </div>
}
