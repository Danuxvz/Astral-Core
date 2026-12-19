import { useEffect, useMemo, useRef, useState } from "react"
import type { Perk, PerkType, PerkDraftPayload } from "../../../../types/Types"
import { useSession } from "../../../../db/useSession"
import { useCatalogStore } from "../../../../db/store/CatalogStore"
import { useAdminModeStore } from "../../../../db/store/AdminModeStore"
import { getCreatorIdentity } from "../../../../services/CreatorService"
import { savePerk, deletePerk } from "../../../../services/PerkService"
import {
  resolveDraftUserId,
  clearDraftForOrigin,
} from "../../../../services/DraftService"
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

const CORE_SORT_PRIORITY = ["Desventaja"]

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

/**
 * Normalize a legacy `perkType` value. "Desventaja" was a PerkType
 * before it became an Astral Core — old drafts may still carry it.
 */
function normalizePerkType(raw: unknown): PerkType {
  if (raw === "Restricción") return "Restricción"
  // "Perk", "Desventaja", undefined, or anything else → Perk
  return "Perk"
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
  const identity = useMemo(
    () => getCreatorIdentity(session, adminMode),
    [session, adminMode]
  )

  const seeded = useMemo(() => {
    if (draftPayload) {
      // Defensive: old drafts predate `tags`, `icon`, `hasSlotBonus`,
      // `slotsBonus` and the Desventaja→Perk type change. Fill in
      // safe defaults so the editor doesn't crash on `tags.map` etc.
      const raw = draftPayload as Partial<PerkDraftPayload> & {
        perkType?: unknown
      }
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
        slotsBonus:
          typeof raw.slotsBonus === "string" ? raw.slotsBonus : "",
        isPublished: raw.isPublished ?? true,
      }
    }
    if (initialData) {
      const isRestriction = initialData.perk_type === "Restricción"
      const slotNum = initialData.slots_bonus
      const hasSlotValue =
        slotNum !== undefined && slotNum !== null && slotNum !== 0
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
      isPublished: true,
    }
  }, [initialData, draftPayload])

  const [perkId] = useState(seeded.perkId)
  const [name, setName] = useState(seeded.name)
  const [description, setDescription] = useState(seeded.description)
  const [tier, setTier] = useState(seeded.tier)
  const [perkType, setPerkType] = useState<PerkType>(seeded.perkType)
  const [icon, setIcon] = useState(seeded.icon)
  const [astralCoreId, setAstralCoreId] = useState<string | null>(
    seeded.astralCoreId
  )
  const [tags, setTags] = useState<string[]>(seeded.tags)
  const [hasSlotBonus, setHasSlotBonus] = useState(seeded.hasSlotBonus)
  const [slotsBonus, setSlotsBonus] = useState(seeded.slotsBonus)
  const [isPublished, setIsPublished] = useState(seeded.isPublished)

  const [showTagPicker, setShowTagPicker] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const catalogLoaded = useCatalogStore((s) => s.loaded)
  const loadCatalogs = useCatalogStore((s) => s.loadCatalogs)
  const astralCores = useCatalogStore((s) => s.astralCores)

  useEffect(() => {
    if (!catalogLoaded) loadCatalogs()
  }, [catalogLoaded, loadCatalogs])

  const sortedCores = useMemo(() => sortCores(astralCores), [astralCores])

  const handleSetType = (t: PerkType) => {
    setPerkType(t)
    if (t === "Perk" && !hasSlotBonus && slotsBonus.trim() !== "") {
      setHasSlotBonus(true)
    }
  }

  const addTag = (slug: string) => {
    if (tags.includes(slug)) return
    setTags([...tags, slug])
  }

  const removeTag = (slug: string) => {
    setTags(tags.filter((t) => t !== slug))
  }

  // ─── Draft persistence ───────────────────────────────────
  const stateSnapshot = useMemo(
    () =>
      JSON.stringify({
        name,
        description,
        tier,
        perkType,
        icon,
        astralCoreId,
        tags,
        hasSlotBonus,
        slotsBonus,
        isPublished,
      }),
    [
      name,
      description,
      tier,
      perkType,
      icon,
      astralCoreId,
      tags,
      hasSlotBonus,
      slotsBonus,
      isPublished,
    ]
  )

  const lastPersistedRef = useRef(stateSnapshot)

  const latestStateRef = useRef<PerkDraftPayload>({
    perkId,
    name,
    description,
    tier,
    perkType,
    icon,
    astralCoreId,
    tags,
    hasSlotBonus,
    slotsBonus,
    isPublished,
  })

  useEffect(() => {
    latestStateRef.current = {
      perkId,
      name,
      description,
      tier,
      perkType,
      icon,
      astralCoreId,
      tags,
      hasSlotBonus,
      slotsBonus,
      isPublished,
    }
  }, [
    perkId,
    name,
    description,
    tier,
    perkType,
    icon,
    astralCoreId,
    tags,
    hasSlotBonus,
    slotsBonus,
    isPublished,
  ])

  useEffect(() => {
    return () => {
      const currentSnapshot = JSON.stringify({
        name: latestStateRef.current.name,
        description: latestStateRef.current.description,
        tier: latestStateRef.current.tier,
        perkType: latestStateRef.current.perkType,
        icon: latestStateRef.current.icon,
        astralCoreId: latestStateRef.current.astralCoreId,
        tags: latestStateRef.current.tags,
        hasSlotBonus: latestStateRef.current.hasSlotBonus,
        slotsBonus: latestStateRef.current.slotsBonus,
        isPublished: latestStateRef.current.isPublished,
      })
      if (currentSnapshot === lastPersistedRef.current) return

      const payload = latestStateRef.current
      const hasContent =
        payload.name.trim() !== "" || payload.description.trim() !== ""
      if (!hasContent) return

      onDraftSave(payload, originId)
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
        setError(
          isRestriction
            ? "Indica cuántos espacios otorga la restricción."
            : "Indica cuántos espacios otorga el perk."
        )
        return
      }
      const n = Number(trimmed)
      if (isNaN(n) || !Number.isInteger(n)) {
        setError("Los espacios deben ser un número entero.")
        return
      }
      parsedSlots = n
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
  // Defensive — should always be an array thanks to seeding, but guard
  // against any future write path that forgets to include `tags`.
  const safeTags = Array.isArray(tags) ? tags : []

  return (
    <div className="perk-editor">
      <header className="perk-editor-header">
        <IconUploader value={icon} onChange={setIcon} size={48} />
        <input
          type="text"
          className="perk-editor-name"
          placeholder="Nombre del perk"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <TierSelector value={tier} onChange={setTier} />
      </header>

      {error && <div className="perk-editor-error">{error}</div>}

      <div className="perk-editor-type-row">
        <span className="perk-editor-label">Tipo</span>
        <div className="perk-editor-type-group">
          {(["Perk", "Restricción"] as PerkType[]).map((t) => (
            <button
              key={t}
              type="button"
              className={`perk-editor-type-btn${perkType === t ? " is-active" : ""}`}
              onClick={() => handleSetType(t)}
            >
              {TYPE_LABELS[t]}
            </button>
          ))}
        </div>

        {!isRestriction && (
          <>
            <label className="perk-editor-checkbox perk-editor-slot-toggle">
              <input
                type="checkbox"
                checked={hasSlotBonus}
                onChange={(e) => setHasSlotBonus(e.target.checked)}
              />
              <span>Incluye espacios de módulo</span>
            </label>
            {hasSlotBonus && (
              <input
                type="number"
                step="1"
                value={slotsBonus}
                onChange={(e) => setSlotsBonus(e.target.value)}
                placeholder="1"
                className="perk-editor-slot-input"
                aria-label="Cantidad de espacios"
              />
            )}
          </>
        )}

        {isRestriction && (
          <label className="perk-editor-restriction-slots">
            <span>Espacios:</span>
            <input
              type="number"
              step="1"
              value={slotsBonus}
              onChange={(e) => setSlotsBonus(e.target.value)}
              placeholder="2"
              className="perk-editor-slot-input"
              aria-label="Cantidad de espacios"
            />
          </label>
        )}
      </div>

      <div className="perk-editor-fields">
        <label className="perk-editor-field">
          <span>Astral Core</span>
          <select
            value={astralCoreId ?? ""}
            onChange={(e) => setAstralCoreId(e.target.value || null)}
          >
            {sortedCores
              .filter((ac) => ac.name === "Desventaja")
              .map((ac) => (
                <option key={ac.id} value={ac.id}>
                  {ac.name}
                </option>
              ))}
            <option value="">— Origen —</option>
            {sortedCores
              .filter((ac) => ac.name !== "Desventaja")
              .map((ac) => (
                <option key={ac.id} value={ac.id}>
                  {ac.name}
                </option>
              ))}
          </select>
        </label>
      </div>

      <div className="perk-editor-tags">
        <span className="perk-editor-label">Etiquetas</span>
        <div className="perk-editor-tag-list">
          {safeTags.map((slug) => (
            <span key={slug} className="perk-editor-tag-pill">
              <Tag slug={slug} nonInteractive />
              <button
                type="button"
                className="perk-editor-tag-remove"
                onClick={() => removeTag(slug)}
                aria-label={`Quitar ${slug}`}
              >
                ×
              </button>
            </span>
          ))}
          <button
            type="button"
            className="perk-editor-tag-add"
            onClick={() => setShowTagPicker(true)}
          >
            + Etiqueta
          </button>
        </div>
      </div>

      <div className="perk-editor-desc">
        <span className="perk-editor-label">Descripción</span>
        <RichTextEditor
          value={description}
          onChange={setDescription}
          placeholder="Describe el perk…"
          minHeight={120}
        />
      </div>

      <footer className="perk-editor-footer">
        <label className="perk-editor-publish">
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
            className="perk-editor-delete"
            onClick={() => setConfirmDelete(true)}
          >
            Eliminar
          </button>
        )}

        <button
          type="button"
          className="perk-editor-save"
          onClick={handleSave}
          disabled={saving}
        >
          {saving ? "Saving…" : "Save"}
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
        <div className="perk-editor-confirm-backdrop">
          <div className="perk-editor-confirm">
            <p>¿Eliminar "{name}"?</p>
            <div className="perk-editor-confirm-btns">
              <button onClick={() => setConfirmDelete(false)}>
                Cancelar
              </button>
              <button
                className="perk-editor-confirm-danger"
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