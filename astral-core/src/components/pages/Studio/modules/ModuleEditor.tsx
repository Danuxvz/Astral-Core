import { useEffect, useMemo, useRef, useState } from "react"
import type { Module, ModuleCategory, ModuleDraftPayload, Catalog, RangeDefenseType } from "../../../../types/Types"
import { useSession } from "../../../../db/useSession"
import { useCatalogStore } from "../../../../db/store/CatalogStore"
import { useModuleStore } from "../../../../db/store/ModuleStore"
import { useTagStore } from "../../../../db/store/TagStore"
import { useAdminModeStore } from "../../../../db/store/AdminModeStore"
import { getCreatorIdentity } from "../../../../services/CreatorService"
import { supabase } from "../../../../db/Supabase"
import { saveModule, deleteModule } from "../../../../services/ModuleService"
import ModuleVariantEditor from "./ModuleVariantEditor"
import { resolveDraftUserId, clearDraftForOrigin } from "../../../../services/DraftService"
import { getRangeDefenseTag, isRangeDefenseTag, isStatRequirementTag, RANGE_DEFENSE_LABELS } from "../../../../services/moduleTagRules"
import IconUploader from "../../../ui/IconUploader"
import TierSelector from "../../../ui/TierSelector"
import RichTextEditor from "../../../ui/RichTextEditor"
import Tag from "../../../ui/Tag"
import { TagPickerModal } from "../../../ui/RichTextModals"
import "../../../styles/ModuleEditor.scss"

interface ModuleEditorProps {
  initialData?: Module
  draftPayload?: ModuleDraftPayload
  originId: string | null
  onSaved: (id: string) => void
  onDeleted: (id: string) => void
  onDraftSave: (payload: ModuleDraftPayload, originId: string | null) => void
  onDraftClear: (originId: string | null) => void
}

const RANGE_TYPE_DEFAULTS = ["target", "projectile", "invocation", "area", "infusion", "touch", "self", "line", "cone", "targeted", "ray", "aura"]
const ELEMENT_DEFAULTS = ["physical", "fire", "ice", "wind", "lightning", "earth", "dark", "light", "psychic", "heal"]
const TIMING_DEFAULTS = ["skill_scope", "on_activation", "on_EP_use", "on_turn_start", "on_turn_end", "on_damage", "on_reaction", "on_miss"]
const DURATION_DEFAULTS = ["instant", "scene", "turn", "indefinite", "round"]
const TYPE_LABELS: Record<ModuleCategory, string> = { effect: "Efecto", range: "Rango", special: "Especial" }

function stripDerivedTags(tags: readonly string[] | null | undefined): string[] {
  const derived = new Set([...ELEMENT_DEFAULTS, ...RANGE_TYPE_DEFAULTS, ...TIMING_DEFAULTS, ...DURATION_DEFAULTS, "special_category", "ep_cost", "hp_cost"])
  return (tags ?? []).filter((slug) => !derived.has(slug.trim().toLowerCase()) && !isRangeDefenseTag(slug))
}

export default function ModuleEditor({ initialData, draftPayload, originId, onSaved, onDeleted, onDraftSave, onDraftClear }: ModuleEditorProps) {
  const { session } = useSession()
  const adminMode = useAdminModeStore((state) => state.adminMode)
  const identity = useMemo(() => getCreatorIdentity(session, adminMode), [session, adminMode])
  const catalogById = useCatalogStore((state) => state.catalogById)
  const moduleToCatalogs = useCatalogStore((state) => state.moduleToCatalogs)
  const catalogs = useCatalogStore((state) => state.catalogs)
  const catalogLoaded = useCatalogStore((state) => state.loaded)
  const loadCatalogs = useCatalogStore((state) => state.loadCatalogs)
  const tagLoaded = useTagStore((state) => state.loaded)
  const loadTags = useTagStore((state) => state.loadTags)
  const tagsBySlug = useTagStore((state) => state.tagsBySlug)

  const seeded = useMemo(() => {
    if (draftPayload) {
      const draftTags = Array.isArray(draftPayload.tags) ? draftPayload.tags : []
      return {
        moduleId: draftPayload.moduleId,
        name: draftPayload.name, icon: draftPayload.icon, iconTint: true,
        moduleType: draftPayload.moduleType, tier: draftPayload.tier,
        rangeType: draftPayload.rangeType, rangeValue: draftPayload.rangeValue,
        rangeDefenseType: draftPayload.rangeDefenseType ?? (draftPayload.moduleType === "range" ? getRangeDefenseTag(draftTags) : ""),
        invocationNpcId: draftPayload.invocationNpcId ?? null,
        duration: draftPayload.duration, element: draftPayload.element, timing: draftPayload.timing,
        catalogId: draftPayload.catalogId ?? null,
        description: draftPayload.description, tags: stripDerivedTags(draftTags),
        costTagSlug: draftPayload.costTagSlug === "hp_cost" ? "hp_cost" : draftPayload.costTagSlug === "other" || draftPayload.costTagSlug === "misc" ? "other" : "ep_cost",
        costValue: draftPayload.costValue ?? (draftPayload.costTagSlug && !["ep_cost", "hp_cost", "other", "misc"].includes(draftPayload.costTagSlug) ? draftPayload.costTagSlug : ""),
        isPublished: draftPayload.isPublished,
      }
    }
    if (initialData) {
      const existingTags = initialData.tags ?? []
      return {
        moduleId: initialData.id,
        name: initialData.name, icon: initialData.icon, iconTint: true,
        moduleType: initialData.module_type, tier: initialData.tier,
        rangeType: initialData.range_type ?? "", rangeValue: String(initialData.range_value ?? ""),
        rangeDefenseType: initialData.module_type === "range" ? getRangeDefenseTag(existingTags) : "",
        invocationNpcId: initialData.invocation_npc_id ?? null,
        duration: initialData.duration ?? "", element: initialData.element ?? "", timing: initialData.timing ?? "",
        catalogId: initialData.origin_catalog_id ?? moduleToCatalogs[initialData.id]?.find((catalog) => !catalog.is_central)?.id ?? moduleToCatalogs[initialData.id]?.[0]?.id ?? null,
        description: initialData.description, tags: stripDerivedTags(existingTags),
        costTagSlug: initialData.cost_tag === "hp_cost" ? "hp_cost" : initialData.cost_tag && !["ep_cost", "other", "misc"].includes(initialData.cost_tag) ? "other" : initialData.cost_tag === "other" || initialData.cost_tag === "misc" ? "other" : "ep_cost",
        costValue: initialData.cost_value ?? (initialData.cost_tag && !["ep_cost", "hp_cost", "other", "misc"].includes(initialData.cost_tag) ? initialData.cost_tag : ""),
        isPublished: initialData.status !== "hidden",
      }
    }
    const newId = crypto.randomUUID()
    return {
      moduleId: newId, name: "", icon: "", iconTint: true,
      moduleType: "effect" as ModuleCategory, tier: 1, rangeType: "", rangeValue: "",
      rangeDefenseType: "" as RangeDefenseType | "", invocationNpcId: null as string | null, duration: "instant", element: "", timing: "",
      catalogId: null as string | null, description: "", tags: [] as string[], costTagSlug: "ep_cost", costValue: "", isPublished: true,
    }
  }, [initialData, draftPayload, moduleToCatalogs])

  const [moduleId] = useState(seeded.moduleId)
  const [name, setName] = useState(seeded.name)
  const [icon, setIcon] = useState(seeded.icon)
  const [iconTint] = useState(true)
  const [moduleType, setModuleType] = useState<ModuleCategory>(seeded.moduleType)
  const [tier, setTier] = useState(seeded.tier)
  const [rangeType, setRangeType] = useState(seeded.rangeType)
  const [rangeValue, setRangeValue] = useState(seeded.rangeValue)
  const [rangeDefenseType, setRangeDefenseType] = useState<RangeDefenseType | "">(seeded.rangeDefenseType)
  const [invocationNpcId, setInvocationNpcId] = useState<string | null>(seeded.invocationNpcId)
  const [invocationNpcs, setInvocationNpcs] = useState<Array<{ id: string; name: string }>>([])
  const [duration, setDuration] = useState(seeded.duration)
  const [element, setElement] = useState(seeded.element)
  const [timing, setTiming] = useState(seeded.timing)
  const [catalogId, setCatalogId] = useState<string | null>(seeded.catalogId)
  const userTouchedCatalogRef = useRef(false)
  const [description, setDescription] = useState(seeded.description)
  const [tags, setTags] = useState<string[]>(seeded.tags)
  const [costTagSlug, setCostTagSlug] = useState<string>(seeded.costTagSlug)
  const [costValue, setCostValue] = useState<string>(seeded.costValue)
  const [showTagPicker, setShowTagPicker] = useState(false)
  const [isPublished, setIsPublished] = useState(seeded.isPublished)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    let cancelled = false
    void supabase.from("characters").select("id,name")
      .eq("character_kind", "npc").eq("status", "active").contains("tags", ["Invocation"])
      .order("name", { ascending: true })
      .then(({ data, error }) => {
        if (error) { console.warn("Could not load Invocation NPCs for range modules", error); return }
        if (!cancelled) setInvocationNpcs((data ?? []) as Array<{ id: string; name: string }>)
      })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    if (!catalogLoaded) void loadCatalogs()
    if (!tagLoaded) void loadTags()
  }, [catalogLoaded, loadCatalogs, tagLoaded, loadTags])

  useEffect(() => {
    if (userTouchedCatalogRef.current || !initialData || !catalogLoaded || catalogId) return
    const origin = moduleToCatalogs[initialData.id]?.find((catalog) => !catalog.is_central)
      ?? moduleToCatalogs[initialData.id]?.[0]
    if (origin) setCatalogId(origin.id)
  }, [initialData, catalogLoaded, moduleToCatalogs, catalogId])

  const tagLabel = (slug: string) => tagsBySlug[slug]?.name ?? slug
  const durationOptions = useMemo(() => {
    const configuredDurations = Object.values(tagsBySlug)
      .filter((tag) => tag.category?.toLowerCase() === "duration")
      .sort((a, b) => (a.sort_order ?? Number.MAX_SAFE_INTEGER) - (b.sort_order ?? Number.MAX_SAFE_INTEGER) || a.name.localeCompare(b.name))
      .map((tag) => tag.slug)
    return [...new Set([...DURATION_DEFAULTS, ...configuredDurations, ...(duration ? [duration] : [])])]
  }, [tagsBySlug, duration])
  const timingOptions = useMemo(() => {
    const configuredTimings = Object.values(tagsBySlug)
      .filter((tag) => tag.category?.toLowerCase() === "special")
      .sort((a, b) => (a.sort_order ?? Number.MAX_SAFE_INTEGER) - (b.sort_order ?? Number.MAX_SAFE_INTEGER) || a.name.localeCompare(b.name))
      .map((tag) => tag.slug)
    return [...new Set([...TIMING_DEFAULTS, ...configuredTimings, ...(timing ? [timing] : [])])]
  }, [tagsBySlug, timing])
  const selectedCatalog: Catalog | undefined = catalogId ? catalogById[catalogId] : undefined
  const previewTintColor = iconTint && selectedCatalog?.color ? selectedCatalog.color : undefined

  const stateSnapshot = useMemo(() => JSON.stringify({ name, icon, iconTint, moduleType, tier, rangeType, rangeValue, rangeDefenseType, invocationNpcId, duration, element, timing, catalogId, description, tags, costTagSlug, costValue, isPublished }), [name, icon, iconTint, moduleType, tier, rangeType, rangeValue, rangeDefenseType, invocationNpcId, duration, element, timing, catalogId, description, tags, costTagSlug, costValue, isPublished])
  const lastPersistedRef = useRef(stateSnapshot)
  const latestStateRef = useRef<ModuleDraftPayload>({ moduleId, name, icon, iconTint, moduleType, tier, rangeType, rangeValue, rangeDefenseType, invocationNpcId, duration, element, timing, catalogId, description, tags, costTagSlug, costValue, isPublished })
  useEffect(() => {
    latestStateRef.current = { moduleId, name, icon, iconTint, moduleType, tier, rangeType, rangeValue, rangeDefenseType, invocationNpcId, duration, element, timing, catalogId, description, tags, costTagSlug, costValue, isPublished }
  }, [moduleId, name, icon, iconTint, moduleType, tier, rangeType, rangeValue, rangeDefenseType, invocationNpcId, duration, element, timing, catalogId, description, tags, costTagSlug, costValue, isPublished])

  useEffect(() => () => {
    const payload = latestStateRef.current
    const changed = JSON.stringify({ name: payload.name, icon: payload.icon, iconTint: payload.iconTint, moduleType: payload.moduleType, tier: payload.tier, rangeType: payload.rangeType, rangeValue: payload.rangeValue, rangeDefenseType: payload.rangeDefenseType, invocationNpcId: payload.invocationNpcId, duration: payload.duration, element: payload.element, timing: payload.timing, catalogId: payload.catalogId, description: payload.description, tags: payload.tags, costTagSlug: payload.costTagSlug, costValue: payload.costValue, isPublished: payload.isPublished }) !== lastPersistedRef.current
    if (!changed) return
    if (payload.name.trim() || payload.icon || payload.description.trim()) onDraftSave(payload, originId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function buildTags(): string[] {
    const next = tags.filter((slug) => !["special_category", "ep_cost", "hp_cost"].includes(slug.trim().toLowerCase()) && !isRangeDefenseTag(slug))
    if (moduleType === "effect" && element) next.push(element)
    if (moduleType === "range") { if (rangeType) next.push(rangeType); if (rangeDefenseType) next.push(rangeDefenseType) }
    if (moduleType === "special" && timing) next.push(timing)
    return Array.from(new Set(next))
  }

  async function handleSave() {
    if (!name.trim()) { setError("El nombre es obligatorio."); return }
    if (!icon) { setError("Añade un icono."); return }
    if (!catalogId) { setError("Elige una constelación de origen."); return }
    setSaving(true)
    setError(null)
    try {
      await saveModule({
        id: moduleId,
        created_by: identity.created_by,
        creator_tag: identity.creator_tag,
        name: name.trim(), description, tags: buildTags(),
        cost_tag: costValue.trim() ? (costTagSlug || "ep_cost") : null,
        cost_value: costValue.trim() || null,
        tier, module_type: moduleType, icon, icon_tint: iconTint,
        range_type: moduleType === "range" ? rangeType || null : null,
        invocation_npc_id: moduleType === "range" && rangeType === "invocation" ? invocationNpcId : null,
        range_value: moduleType === "range" ? rangeValue || null : null,
        duration: moduleType === "effect" ? duration || null : null,
        element: moduleType === "effect" ? element || null : null,
        timing: moduleType === "special" ? timing || null : null,
        status: isPublished ? "active" : "hidden",
        catalog_id: catalogId,
      })
      await clearDraftForOrigin("module", resolveDraftUserId(session), originId)
      await Promise.all([loadCatalogs(true), useModuleStore.getState().load(true)])
      lastPersistedRef.current = stateSnapshot
      onDraftClear(originId)
      onSaved(moduleId)
    } catch (err) {
      console.error("Save failed", err)
      setError(err instanceof Error ? err.message : "Error al guardar. Inténtalo de nuevo.")
    } finally { setSaving(false) }
  }

  async function handleDelete() {
    try { await deleteModule(moduleId); onDeleted(moduleId) }
    catch (err) { console.error("Delete failed", err); setError(err instanceof Error ? err.message : "Error al eliminar.") }
  }

  return (
    <div className="module-editor">
      <header className="module-editor-header">
        <IconUploader value={icon} onChange={setIcon} previewColor={previewTintColor} previewTint={iconTint} size={56} />
        <input type="text" className="module-editor-name" placeholder="Nombre del módulo" value={name} onChange={(event) => setName(event.target.value)} />
        <TierSelector value={tier} onChange={setTier} />
      </header>
      {error && <div className="module-editor-error">{error}</div>}

      <div className="module-editor-type-row">
        <span className="module-editor-label">Tipo</span>
        <div className="module-editor-type-group">{(["effect", "range", "special"] as ModuleCategory[]).map((type) => <button key={type} type="button" className={`module-editor-type-btn${moduleType === type ? " is-active" : ""}`} onClick={() => setModuleType(type)}>{TYPE_LABELS[type]}</button>)}</div>
        {moduleType === "range" && <label className="module-editor-range-defense-field"><span>Defensa:</span><select value={rangeDefenseType} onChange={(event) => setRangeDefenseType(event.target.value as RangeDefenseType | "")} aria-label="Tipo de defensa que apunta el rango"><option value="magical_req">Magical</option><option value="physical_req">Physical</option><option value="mixed_req">Mixed</option></select></label>}
        <label className={`module-editor-cost-field${moduleType === "range" ? " module-editor-cost-field--after-defense" : ""}`}>
          <span>Requisito:</span><input type="text" value={costValue} onChange={(event) => setCostValue(event.target.value)} placeholder="Valor o requisito" aria-label="Valor del costo o texto del requisito" />
          <select value={costTagSlug} onChange={(event) => setCostTagSlug(event.target.value)} aria-label="Tipo de requisito"><option value="ep_cost">EP</option><option value="hp_cost">HP</option><option value="other">Other</option></select>
        </label>
      </div>

      {moduleType === "effect" && <div className="module-editor-fields">
        <label className="module-editor-field"><span>Elemento</span><select value={element} onChange={(event) => setElement(event.target.value)}><option value="">—</option>{ELEMENT_DEFAULTS.map((entry) => <option key={entry} value={entry}>{tagLabel(entry)}</option>)}</select></label>
        <label className="module-editor-field"><span>Duración</span><select value={duration} onChange={(event) => setDuration(event.target.value)}><option value="">—</option>{durationOptions.map((entry) => <option key={entry} value={entry}>{tagLabel(entry)}</option>)}</select></label>
      </div>}
      {moduleType === "range" && <div className="module-editor-fields">
        <label className="module-editor-field"><span>Tipo de rango</span><input type="text" list="range-type-options" value={rangeType} onChange={(event) => setRangeType(event.target.value)} placeholder="projectile, area, …" /><datalist id="range-type-options">{RANGE_TYPE_DEFAULTS.map((entry) => <option key={entry} value={entry}>{tagLabel(entry)}</option>)}</datalist></label>
        <label className="module-editor-field"><span>Distancia</span><input type="text" value={rangeValue} onChange={(event) => setRangeValue(event.target.value)} placeholder="10, todo, …" /></label>
      </div>}
      {moduleType === "special" && <div className="module-editor-fields"><label className="module-editor-field"><span>Timing</span><select value={timing} onChange={(event) => setTiming(event.target.value)}><option value="">—</option>{timingOptions.map((entry) => <option key={entry} value={entry}>{tagLabel(entry)}</option>)}</select></label></div>}
      {moduleType === "range" && rangeType === "invocation" && <div className="module-editor-fields"><label className="module-editor-field"><span>Linked Invocation NPC</span><select value={invocationNpcId ?? ""} onChange={(event) => setInvocationNpcId(event.target.value || null)}><option value="">No NPC linked</option>{invocationNpcs.map((npc) => <option key={npc.id} value={npc.id}>{npc.name}</option>)}</select><small>Only published NPCs tagged “Invocation” appear here.</small></label></div>}

      <div className="module-editor-fields">
        <div className="module-editor-tags"><span className="module-editor-label">Etiquetas</span><div className="module-editor-tag-list">
          {tags.map((slug) => <span key={slug} className="module-editor-tag-pill"><Tag slug={slug} category={isStatRequirementTag(slug) ? "restriction" : undefined} nonInteractive /><button type="button" className="module-editor-tag-remove" onClick={() => setTags((current) => current.filter((entry) => entry !== slug))} aria-label={`Quitar ${tagLabel(slug)}`}>×</button></span>)}
          {moduleType === "range" && rangeDefenseType && <span className="module-editor-tag-pill"><Tag slug={rangeDefenseType} category="restriction" nonInteractive>{RANGE_DEFENSE_LABELS[rangeDefenseType]}</Tag><button type="button" className="module-editor-tag-remove" onClick={() => setRangeDefenseType("")} aria-label={`Quitar ${RANGE_DEFENSE_LABELS[rangeDefenseType]}`}>×</button></span>}
          <button type="button" className="module-editor-tag-add" onClick={() => setShowTagPicker(true)}>+ Añadir etiqueta</button>
        </div></div>
        <label className="module-editor-field"><span>Constelación de origen</span><select value={catalogId ?? ""} onChange={(event) => { userTouchedCatalogRef.current = true; setCatalogId(event.target.value || null) }}>
          <option value="">Selecciona una constelación…</option>
          {catalogs.filter((catalog) => !catalog.is_central).map((catalog) => <option key={catalog.id} value={catalog.id}>{catalog.name}</option>)}
          {catalogs.filter((catalog) => catalog.is_central).map((catalog) => <option key={catalog.id} value={catalog.id}>Abyssal · {catalog.name}</option>)}
        </select></label>
      </div>

      <div className="module-editor-desc"><span className="module-editor-label">Descripción</span><RichTextEditor value={description} onChange={setDescription} placeholder="Describe el módulo…" minHeight={120} /></div>
      {initialData && <ModuleVariantEditor module={initialData} />}
      <footer className="module-editor-footer"><label className="module-editor-publish"><input type="checkbox" checked={isPublished} onChange={(event) => setIsPublished(event.target.checked)} /><span>Publicar en el catálogo</span></label>
        {initialData && <button type="button" className="module-editor-delete" onClick={() => setConfirmDelete(true)}>Eliminar módulo</button>}
        <button type="button" className="module-editor-save" onClick={handleSave} disabled={saving}>{saving ? "Guardando…" : "Guardar"}</button>
      </footer>

      {showTagPicker && <TagPickerModal onPick={(slug) => { if (moduleType === "range" && isRangeDefenseTag(slug)) setRangeDefenseType(slug); else setTags((current) => current.includes(slug) ? current : [...current, slug]); setShowTagPicker(false) }} onClose={() => setShowTagPicker(false)} />}
      {confirmDelete && <div className="module-editor-confirm-backdrop"><div className="module-editor-confirm"><p>¿Eliminar el módulo “{name}”?</p><div className="module-editor-confirm-btns"><button type="button" onClick={() => setConfirmDelete(false)}>Cancelar</button><button type="button" className="module-editor-confirm-danger" onClick={handleDelete}>Eliminar</button></div></div></div>}
    </div>
  )
}
