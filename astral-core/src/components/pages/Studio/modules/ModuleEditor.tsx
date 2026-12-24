import { useEffect, useMemo, useRef, useState } from "react"
import type {
  Module,
  ModuleCategory,
  ModuleDraftPayload,
  Catalog,
  RangeDefenseType,
} from "../../../../types/Types"
import { useSession } from "../../../../db/useSession"
import { isAbyssalCatalog, useCatalogStore } from "../../../../db/store/CatalogStore"
import { useTagStore } from "../../../../db/store/TagStore"
import { useAdminModeStore } from "../../../../db/store/AdminModeStore"
import { getCreatorIdentity } from "../../../../services/CreatorService"
import { saveModule, deleteModule } from "../../../../services/ModuleService"
import { resolveDraftUserId, clearDraftForOrigin } from "../../../../services/DraftService"
import {
  getRangeDefenseTag,
  isRangeDefenseTag,
  isStatRequirementTag,
  RANGE_DEFENSE_LABELS,
} from "../../../../services/moduleTagRules"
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

const RANGE_TYPE_DEFAULTS = [
  "target", "projectile", "invocation", "area", "infusion",
  "touch", "self", "line", "cone", "targeted", "ray", "aura",
]

const ELEMENT_DEFAULTS = [
  "physical", "fire", "ice", "wind", "lightning",
  "earth", "dark", "light", "psychic", "heal",
]

const TIMING_DEFAULTS = [
  "skill_scope", "on_activation", "on_EP_use",
  "on_turn_start", "on_turn_end", "on_damage",
  "on_reaction", "on_miss",
]

const DURATION_DEFAULTS = ["instant", "scene", "turn", "indefinite", "round"]

const TYPE_LABELS: Record<ModuleCategory, string> = {
  effect: "Efecto",
  range: "Rango",
  special: "Especial",
}

function stripDerivedTags(tags: readonly string[] | null | undefined): string[] {
  const derived = new Set([
    ...ELEMENT_DEFAULTS,
    ...RANGE_TYPE_DEFAULTS,
    ...TIMING_DEFAULTS,
    ...DURATION_DEFAULTS,
    "special_category",
    "ep_cost",
    "hp_cost",
  ])
  return (tags ?? []).filter(
    (slug) => !derived.has(slug) && !isRangeDefenseTag(slug)
  )
}

export default function ModuleEditor({
  initialData,
  draftPayload,
  originId,
  onSaved,
  onDeleted,
  onDraftSave,
  onDraftClear,
}: ModuleEditorProps) {
  const { session } = useSession()
  const adminMode = useAdminModeStore((s) => s.adminMode)
  const identity = useMemo(
    () => getCreatorIdentity(session, adminMode),
    [session, adminMode]
  )

  const moduleToCatalogs = useCatalogStore((s) => s.moduleToCatalogs)
  const catalogById = useCatalogStore((s) => s.catalogById)

  const seeded = useMemo(() => {
    if (draftPayload) {
      const draftTags = Array.isArray(draftPayload.tags) ? draftPayload.tags : []
      return {
        moduleId: draftPayload.moduleId,
        name: draftPayload.name,
        icon: draftPayload.icon,
        iconTint: draftPayload.iconTint,
        moduleType: draftPayload.moduleType,
        tier: draftPayload.tier,
        rangeType: draftPayload.rangeType,
        rangeValue: draftPayload.rangeValue,
        rangeDefenseType:
          draftPayload.rangeDefenseType ??
          (draftPayload.moduleType === "range" ? getRangeDefenseTag(draftTags) : ""),
        duration: draftPayload.duration,
        element: draftPayload.element,
        timing: draftPayload.timing,
        catalogId:
          draftPayload.catalogId && !isAbyssalCatalog(catalogById[draftPayload.catalogId])
            ? draftPayload.catalogId
            : null,
        description: draftPayload.description,
        tags: stripDerivedTags(draftTags),
        costTagSlug:
          draftPayload.costTagSlug === "ep_cost" || draftPayload.costTagSlug === "hp_cost"
            ? draftPayload.costTagSlug
            : "",
        costValue:
          draftPayload.costValue ??
          (draftPayload.costTagSlug && draftPayload.costTagSlug !== "ep_cost" && draftPayload.costTagSlug !== "hp_cost"
            ? draftPayload.costTagSlug
            : ""),
        isPublished: draftPayload.isPublished,
      }
    }
    if (initialData) {
      const existingCatalogs = moduleToCatalogs[initialData.id] ?? []
      const existingTags = initialData.tags ?? []
      return {
        moduleId: initialData.id,
        name: initialData.name,
        icon: initialData.icon,
        iconTint: initialData.icon_tint ?? false,
        moduleType: initialData.module_type,
        tier: initialData.tier,
        rangeType: initialData.range_type ?? "",
        rangeValue: String(initialData.range_value ?? ""),
        rangeDefenseType:
          initialData.module_type === "range" ? getRangeDefenseTag(existingTags) : "",
        duration: initialData.duration ?? "",
        element: initialData.element ?? "",
        timing: initialData.timing ?? "",
        catalogId: existingCatalogs[0]?.id ?? null,
        description: initialData.description,
        tags: stripDerivedTags(existingTags),
        costTagSlug:
          initialData.cost_tag === "ep_cost" || initialData.cost_tag === "hp_cost"
            ? initialData.cost_tag
            : "",
        costValue:
          initialData.cost_value ??
          (initialData.cost_tag && initialData.cost_tag !== "ep_cost" && initialData.cost_tag !== "hp_cost"
            ? initialData.cost_tag
            : ""),
        isPublished: initialData.status !== "hidden",
      }
    }
    return {
      moduleId: crypto.randomUUID(),
      name: "",
      icon: "",
      iconTint: false,
      moduleType: "effect" as ModuleCategory,
      tier: 1,
      rangeType: "",
      rangeValue: "",
      rangeDefenseType: "" as RangeDefenseType | "",
      duration: "instant",
      element: "",
      timing: "",
      catalogId: null as string | null,
      description: "",
      tags: [] as string[],
      costTagSlug: "",
      costValue: "",
      isPublished: true,
    }
  }, [initialData, draftPayload, moduleToCatalogs, catalogById])

  const [moduleId] = useState(seeded.moduleId)
  const [name, setName] = useState(seeded.name)
  const [icon, setIcon] = useState(seeded.icon)
  const [iconTint, setIconTint] = useState(seeded.iconTint)
  const [moduleType, setModuleType] = useState<ModuleCategory>(seeded.moduleType)
  const [tier, setTier] = useState(seeded.tier)
  const [rangeType, setRangeType] = useState(seeded.rangeType)
  const [rangeValue, setRangeValue] = useState(seeded.rangeValue)
  const [rangeDefenseType, setRangeDefenseType] = useState<RangeDefenseType | "">(
    seeded.rangeDefenseType
  )
  const [duration, setDuration] = useState(seeded.duration)
  const [element, setElement] = useState(seeded.element)
  const [timing, setTiming] = useState(seeded.timing)
  const [catalogId, setCatalogId] = useState<string | null>(seeded.catalogId)
  const [description, setDescription] = useState(seeded.description)
  const [tags, setTags] = useState<string[]>(seeded.tags)
  const [costTagSlug, setCostTagSlug] = useState<string>(seeded.costTagSlug)
  const [costValue, setCostValue] = useState<string>(seeded.costValue)
  const [showTagPicker, setShowTagPicker] = useState(false)
  const [isPublished, setIsPublished] = useState(seeded.isPublished)

  const userTouchedCatalogRef = useRef(false)

  useEffect(() => {
    if (userTouchedCatalogRef.current) return
    if (!initialData) return
    const existingCatalogs = moduleToCatalogs[initialData.id] ?? []
    if (existingCatalogs.length === 0) return
    if (catalogId === null) {
      setCatalogId(existingCatalogs[0].id)
    }
  }, [moduleToCatalogs, initialData, catalogId])

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const catalogLoaded = useCatalogStore((s) => s.loaded)
  const loadCatalogs = useCatalogStore((s) => s.loadCatalogs)
  const catalogs = useCatalogStore((s) => s.catalogs)

  const tagLoaded = useTagStore((s) => s.loaded)
  const loadTags = useTagStore((s) => s.loadTags)
  const tagsBySlug = useTagStore((s) => s.tagsBySlug)

  useEffect(() => {
    if (!catalogLoaded) loadCatalogs()
    if (!tagLoaded) loadTags()
  }, [catalogLoaded, loadCatalogs, tagLoaded, loadTags])

  useEffect(() => {
    if (!catalogLoaded || !catalogId) return
    if (isAbyssalCatalog(catalogById[catalogId])) setCatalogId(null)
  }, [catalogLoaded, catalogId, catalogById])

  const tagLabel = (slug: string) => tagsBySlug[slug]?.name ?? slug
  const selectedCatalog: Catalog | undefined = catalogId
    ? catalogById[catalogId]
    : undefined
  const previewTintColor =
    iconTint && selectedCatalog?.color && !isAbyssalCatalog(selectedCatalog)
      ? selectedCatalog.color
      : undefined

  const stateSnapshot = useMemo(
    () =>
      JSON.stringify({
        name, icon, iconTint, moduleType, tier, rangeType, rangeValue,
        rangeDefenseType, duration, element, timing, catalogId, description,
        tags, costTagSlug, costValue, isPublished,
      }),
    [name, icon, iconTint, moduleType, tier, rangeType, rangeValue,
      rangeDefenseType, duration, element, timing, catalogId, description,
      tags, costTagSlug, costValue, isPublished]
  )

  const lastPersistedRef = useRef(stateSnapshot)

  const latestStateRef = useRef<ModuleDraftPayload>({
    moduleId, name, icon, iconTint, moduleType, tier, rangeType, rangeValue,
    rangeDefenseType, duration, element, timing, catalogId, description,
    tags, costTagSlug, costValue, isPublished,
  })

  useEffect(() => {
    latestStateRef.current = {
      moduleId, name, icon, iconTint, moduleType, tier, rangeType, rangeValue,
      rangeDefenseType, duration, element, timing, catalogId, description,
      tags, costTagSlug, costValue, isPublished,
    }
  }, [moduleId, name, icon, iconTint, moduleType, tier, rangeType, rangeValue,
    rangeDefenseType, duration, element, timing, catalogId, description,
    tags, costTagSlug, costValue, isPublished])

  useEffect(() => {
    return () => {
      const currentSnapshot = JSON.stringify({
        name: latestStateRef.current.name,
        icon: latestStateRef.current.icon,
        iconTint: latestStateRef.current.iconTint,
        moduleType: latestStateRef.current.moduleType,
        tier: latestStateRef.current.tier,
        rangeType: latestStateRef.current.rangeType,
        rangeValue: latestStateRef.current.rangeValue,
        rangeDefenseType: latestStateRef.current.rangeDefenseType,
        duration: latestStateRef.current.duration,
        element: latestStateRef.current.element,
        timing: latestStateRef.current.timing,
        catalogId: latestStateRef.current.catalogId,
        description: latestStateRef.current.description,
        tags: latestStateRef.current.tags,
        costTagSlug: latestStateRef.current.costTagSlug,
        costValue: latestStateRef.current.costValue,
        isPublished: latestStateRef.current.isPublished,
      })
      if (currentSnapshot === lastPersistedRef.current) return

      const payload = latestStateRef.current
      const hasContent =
        payload.name.trim() !== "" || payload.icon !== "" ||
        payload.description.trim() !== ""
      if (!hasContent) return

      onDraftSave(payload, originId)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function buildTags(): string[] {
    const arr: string[] = tags.filter(
      (slug) => slug !== "ep_cost" && slug !== "hp_cost" && !isRangeDefenseTag(slug)
    )
    if (moduleType === "effect" && element) arr.push(element)
    if (moduleType === "range") {
      if (rangeType) arr.push(rangeType)
      if (rangeDefenseType) arr.push(rangeDefenseType)
    }
    if (moduleType === "special") {
      arr.push("special_category")
      if (timing) arr.push(timing)
    }
    return Array.from(new Set(arr))
  }

  function addTag(slug: string) {
    if (moduleType === "range" && isRangeDefenseTag(slug)) {
      setRangeDefenseType(slug)
      return
    }
    setTags((current) => current.includes(slug) ? current : [...current, slug])
  }

  function removeTag(slug: string) {
    setTags((current) => current.filter((tag) => tag !== slug))
  }

  async function handleSave() {
    if (!name.trim()) {
      setError("El nombre es obligatorio.")
      return
    }
    if (!icon) {
      setError("Añade un icono.")
      return
    }

    setSaving(true)
    setError(null)

    try {
      await saveModule({
        id: moduleId,
        created_by: identity.created_by,
        creator_tag: identity.creator_tag,
        name: name.trim(),
        description,
        tags: buildTags(),
        cost_tag: costValue.trim() ? costTagSlug || null : null,
        cost_value: costValue.trim() || null,
        tier,
        module_type: moduleType,
        icon,
        icon_tint: iconTint,
        range_type: moduleType === "range" ? rangeType || null : null,
        range_value: moduleType === "range" ? rangeValue || null : null,
        duration: moduleType === "effect" ? duration || null : null,
        element: moduleType === "effect" ? element || null : null,
        timing: moduleType === "special" ? timing || null : null,
        status: isPublished ? "active" : "hidden",
        catalog_id: catalogId,
      })

      await clearDraftForOrigin("module", resolveDraftUserId(session), originId)
      lastPersistedRef.current = stateSnapshot
      onDraftClear(originId)
      onSaved(moduleId)
    } catch (err) {
      console.error("Save failed", err)
      setError("Error al guardar. Inténtalo de nuevo.")
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete() {
    try {
      await deleteModule(moduleId)
      onDeleted(moduleId)
    } catch (err) {
      console.error("Delete failed", err)
      setError("Error al eliminar.")
    }
  }

  return (
    <div className="module-editor">
      <header className="module-editor-header">
        <IconUploader
          value={icon}
          onChange={setIcon}
          previewColor={previewTintColor}
          previewTint={iconTint}
          size={56}
        />
        <input
          type="text"
          className="module-editor-name"
          placeholder="Nombre del módulo"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <TierSelector value={tier} onChange={setTier} />
      </header>

      {error && <div className="module-editor-error">{error}</div>}

      <div className="module-editor-type-row">
        <span className="module-editor-label">Tipo</span>
        <div className="module-editor-type-group">
          {(["effect", "range", "special"] as ModuleCategory[]).map((t) => (
            <button
              key={t}
              type="button"
              className={`module-editor-type-btn${moduleType === t ? " is-active" : ""}`}
              onClick={() => setModuleType(t)}
            >
              {TYPE_LABELS[t]}
            </button>
          ))}
        </div>
        {moduleType === "range" && (
          <label className="module-editor-range-defense-field">
            <span>Defensa:</span>
            <select
              value={rangeDefenseType}
              onChange={(event) =>
                setRangeDefenseType(event.target.value as RangeDefenseType | "")
              }
              aria-label="Tipo de defensa que apunta el rango"
            >
              <option value="magical_req">Magical</option>
              <option value="physical_req">Physical</option>
              <option value="mixed_req">Mixed</option>
            </select>
          </label>
        )}
        <label
          className={
            "module-editor-cost-field" +
            (moduleType === "range" ? " module-editor-cost-field--after-defense" : "")
          }
        >
          <span>Requisito:</span>
          <input
            type="text"
            value={costValue}
            onChange={(event) => setCostValue(event.target.value)}
            placeholder="Valor o requisito"
            aria-label="Valor del costo o texto del requisito"
          />
          <select
            value={costTagSlug}
            onChange={(event) => setCostTagSlug(event.target.value)}
            aria-label="Tipo de requisito"
          >
            <option value="">misc</option>
            <option value="ep_cost">EP</option>
            <option value="hp_cost">HP</option>
          </select>
        </label>
      </div>

      {moduleType === "effect" && (
        <div className="module-editor-fields">
          <label className="module-editor-field">
            <span>Elemento</span>
            <select
              value={element}
              onChange={(e) => setElement(e.target.value)}
            >
              <option value="">—</option>
              {ELEMENT_DEFAULTS.map((el) => (
                <option key={el} value={el}>
                  {tagLabel(el)}
                </option>
              ))}
            </select>
          </label>
          <label className="module-editor-field">
            <span>Duración</span>
            <input
              type="text"
              list="duration-options"
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              placeholder="instant"
            />
            <datalist id="duration-options">
              {DURATION_DEFAULTS.map((d) => (
                <option key={d} value={d}>{tagLabel(d)}</option>
              ))}
            </datalist>
          </label>
        </div>
      )}

      {moduleType === "range" && (
        <div className="module-editor-fields">
          <label className="module-editor-field">
            <span>Tipo de rango</span>
            <input
              type="text"
              list="range-type-options"
              value={rangeType}
              onChange={(e) => setRangeType(e.target.value)}
              placeholder="projectile, area, …"
            />
            <datalist id="range-type-options">
              {RANGE_TYPE_DEFAULTS.map((rt) => (
                <option key={rt} value={rt}>{tagLabel(rt)}</option>
              ))}
            </datalist>
          </label>
          <label className="module-editor-field">
            <span>Distancia</span>
            <input
              type="text"
              value={rangeValue}
              onChange={(e) => setRangeValue(e.target.value)}
              placeholder="10, todo, …"
            />
          </label>
        </div>
      )}

      {moduleType === "special" && (
        <div className="module-editor-fields">
          <label className="module-editor-field">
            <span>Timing</span>
            <select
              value={timing}
              onChange={(e) => setTiming(e.target.value)}
            >
              <option value="">—</option>
              {TIMING_DEFAULTS.map((t) => (
                <option key={t} value={t}>
                  {tagLabel(t)}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      <div className="module-editor-fields">
        <div className="module-editor-tags">
          <span className="module-editor-label">Etiquetas</span>
          <div className="module-editor-tag-list">
            {tags.map((slug) => (
              <span key={slug} className="module-editor-tag-pill">
                <Tag
                  slug={slug}
                  category={isStatRequirementTag(slug) ? "restriction" : undefined}
                  nonInteractive
                />
                <button
                  type="button"
                  className="module-editor-tag-remove"
                  onClick={() => removeTag(slug)}
                  aria-label={`Quitar ${tagLabel(slug)}`}
                >
                  ×
                </button>
              </span>
            ))}
            {moduleType === "range" && rangeDefenseType && (
              <span key={`range-defense-${rangeDefenseType}`} className="module-editor-tag-pill">
                <Tag slug={rangeDefenseType} category="restriction" nonInteractive>
                  {RANGE_DEFENSE_LABELS[rangeDefenseType]}
                </Tag>
                <button
                  type="button"
                  className="module-editor-tag-remove"
                  onClick={() => setRangeDefenseType("")}
                  aria-label={`Quitar ${RANGE_DEFENSE_LABELS[rangeDefenseType]}`}
                >
                  ×
                </button>
              </span>
            )}
            <button type="button" className="module-editor-tag-add" onClick={() => setShowTagPicker(true)}>
              + Añadir etiqueta
            </button>
          </div>
        </div>
        <label className="module-editor-field">
          <span>Constelación</span>
          <select
            value={catalogId ?? ""}
            onChange={(e) => {
              userTouchedCatalogRef.current = true
              setCatalogId(e.target.value || null)
            }}
          >
            <option value="">— Sin constelación —</option>
            {catalogs.filter((c) => !isAbyssalCatalog(c)).map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </label>
        <label className="module-editor-checkbox">
          <input
            type="checkbox"
            checked={iconTint}
            disabled={!selectedCatalog?.color}
            onChange={(e) => setIconTint(e.target.checked)}
          />
          <span>Tintar icono con color de constelación</span>
        </label>
      </div>

      <div className="module-editor-desc">
        <span className="module-editor-label">Descripción</span>
        <RichTextEditor
          value={description}
          onChange={setDescription}
          placeholder="Describe el módulo…"
          minHeight={120}
        />
      </div>

      <footer className="module-editor-footer">
        <label className="module-editor-publish">
          <input
            type="checkbox"
            checked={isPublished}
            onChange={(e) => setIsPublished(e.target.checked)}
          />
          <span>Publicar en el catálogo</span>
        </label>

        {initialData && (
          <button
            type="button"
            className="module-editor-delete"
            onClick={() => setConfirmDelete(true)}
          >
            Eliminar
          </button>
        )}

        <button
          type="button"
          className="module-editor-save"
          onClick={handleSave}
          disabled={saving}
        >
          {saving ? "Guardando…" : "Guardar"}
        </button>
      </footer>

      {showTagPicker && (
        <TagPickerModal
          onPick={(slug) => {
            addTag(slug)
            setShowTagPicker(false)
          }}
          onClose={() => setShowTagPicker(false)}
        />
      )}

      {confirmDelete && (
        <div className="module-editor-confirm-backdrop">
          <div className="module-editor-confirm">
            <p>¿Eliminar "{name}"?</p>
            <div className="module-editor-confirm-btns">
              <button onClick={() => setConfirmDelete(false)}>Cancelar</button>
              <button
                className="module-editor-confirm-danger"
                onClick={handleDelete}
              >
                Eliminar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
