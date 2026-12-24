import { useEffect, useMemo, useRef, useState } from "react"
import type { Tag, TagDraftPayload } from "../../../../types/Types"
import { useSession } from "../../../../db/useSession"
import { useTagStore } from "../../../../db/store/TagStore"
import { useAdminModeStore } from "../../../../db/store/AdminModeStore"
import { getCreatorIdentity } from "../../../../services/CreatorService"
import { saveTag, deleteTag } from "../../../../services/TagService"
import {
  resolveDraftUserId,
  clearDraftForOrigin,
} from "../../../../services/DraftService"
import { getTagPreset, TAG_CATEGORIES } from "../../../ui/Categories"
import TagPreview from "../../../ui/TagPreview"
import RichTextEditor from "../../../ui/RichTextEditor"
import "../../../styles/TagEditor.scss"

interface TagEditorProps {
  initialData?: Tag
  draftPayload?: TagDraftPayload
  originId: string | null
  onSaved: (id: string) => void
  onDeleted: (id: string) => void
  onDraftSave: (payload: TagDraftPayload, originId: string | null) => void
  onDraftClear: (originId: string | null) => void
}

function autoSlug(name: string): string {
  return name.toLowerCase().trim().replace(/\s+/g, "_")
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export default function TagEditor({
  initialData,
  draftPayload,
  originId,
  onSaved,
  onDeleted,
  onDraftSave,
  onDraftClear,
}: TagEditorProps) {
  const { session } = useSession()
  const adminMode = useAdminModeStore((s) => s.adminMode)
  const identity = useMemo(
    () => getCreatorIdentity(session, adminMode),
    [session, adminMode]
  )

  const seeded = useMemo(() => {
    if (draftPayload) {
      return {
        tagId: draftPayload.tagId,
        name: draftPayload.name,
        slug: draftPayload.slug,
        description: draftPayload.description,
        category: draftPayload.category,
        bgColor: draftPayload.bgColor,
        textColor: draftPayload.textColor,
        borderColor: draftPayload.borderColor,
        wikiSlug: draftPayload.wikiSlug,
        sortOrder: draftPayload.sortOrder,
        isPublished: draftPayload.isPublished,
      }
    }
    if (initialData) {
      return {
        tagId: initialData.id,
        name: initialData.name,
        slug: initialData.slug,
        description: initialData.description,
        category: initialData.category ?? null,
        bgColor: initialData.bg_color ?? "",
        textColor: initialData.text_color ?? "",
        borderColor: initialData.border_color ?? "",
        wikiSlug: initialData.wiki_slug ?? "",
        sortOrder:
          initialData.sort_order !== undefined &&
          initialData.sort_order !== null
            ? String(initialData.sort_order)
            : "",
        isPublished: initialData.status !== "hidden",
      }
    }
    return {
      tagId: crypto.randomUUID(),
      name: "",
      slug: "",
      description: "",
      category: null as string | null,
      bgColor: "",
      textColor: "",
      borderColor: "",
      wikiSlug: "",
      sortOrder: "",
      isPublished: true,
    }
  }, [initialData, draftPayload])

  const [tagId] = useState(seeded.tagId)
  const [name, setName] = useState(seeded.name)
  const [slug, setSlug] = useState(seeded.slug)
  const [description, setDescription] = useState(seeded.description)
  const [category, setCategory] = useState<string | null>(seeded.category)
  const [bgColor, setBgColor] = useState(seeded.bgColor)
  const [textColor, setTextColor] = useState(seeded.textColor)
  const [borderColor, setBorderColor] = useState(seeded.borderColor)
  const [wikiSlug, setWikiSlug] = useState(seeded.wikiSlug)
  const [sortOrder, setSortOrder] = useState(seeded.sortOrder)
  const [isPublished, setIsPublished] = useState(seeded.isPublished)

  // Preview value — not persisted, just for testing the with-value look.
  const [previewValue, setPreviewValue] = useState("")

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const tagLoaded = useTagStore((s) => s.loaded)
  const loadTags = useTagStore((s) => s.loadTags)

  useEffect(() => {
    if (!tagLoaded) void loadTags()
  }, [tagLoaded, loadTags])

  const preset = getTagPreset(category)
  const effectiveBg = bgColor || preset.bg
  const effectiveFg = textColor || preset.fg
  const effectiveBorder = borderColor || preset.border

  const categoryOptions = useMemo(
    () => [
      { value: "", label: "— Sin categoría —" },
      ...Object.keys(TAG_CATEGORIES).map((c) => ({
        value: c,
        label: capitalize(c),
      })),
    ],
    []
  )

  // ─── Draft persistence ───────────────────────────────────
  const stateSnapshot = useMemo(
    () =>
      JSON.stringify({
        name,
        slug,
        description,
        category,
        bgColor,
        textColor,
        borderColor,
        wikiSlug,
        sortOrder,
        isPublished,
      }),
    [
      name,
      slug,
      description,
      category,
      bgColor,
      textColor,
      borderColor,
      wikiSlug,
      sortOrder,
      isPublished,
    ]
  )

  const lastPersistedRef = useRef(stateSnapshot)
  const latestStateRef = useRef<TagDraftPayload>({
    tagId,
    name,
    slug,
    description,
    category,
    bgColor,
    textColor,
    borderColor,
    wikiSlug,
    sortOrder,
    isPublished,
  })

  useEffect(() => {
    latestStateRef.current = {
      tagId,
      name,
      slug,
      description,
      category,
      bgColor,
      textColor,
      borderColor,
      wikiSlug,
      sortOrder,
      isPublished,
    }
  }, [
    tagId,
    name,
    slug,
    description,
    category,
    bgColor,
    textColor,
    borderColor,
    wikiSlug,
    sortOrder,
    isPublished,
  ])

  useEffect(() => {
    return () => {
      const currentSnapshot = JSON.stringify({
        name: latestStateRef.current.name,
        slug: latestStateRef.current.slug,
        description: latestStateRef.current.description,
        category: latestStateRef.current.category,
        bgColor: latestStateRef.current.bgColor,
        textColor: latestStateRef.current.textColor,
        borderColor: latestStateRef.current.borderColor,
        wikiSlug: latestStateRef.current.wikiSlug,
        sortOrder: latestStateRef.current.sortOrder,
        isPublished: latestStateRef.current.isPublished,
      })
      if (currentSnapshot === lastPersistedRef.current) return

      const payload = latestStateRef.current
      const hasContent =
        payload.name.trim() !== "" ||
        payload.slug.trim() !== "" ||
        payload.description.trim() !== ""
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
    if (!slug.trim()) {
      setError("El slug es obligatorio.")
      return
    }

    const sortOrderTrimmed = sortOrder.trim()
    let sortOrderNum: number | null = null
    if (sortOrderTrimmed !== "") {
      const parsed = Number(sortOrderTrimmed)
      if (isNaN(parsed)) {
        setError("Sort order debe ser un número.")
        return
      }
      sortOrderNum = parsed
    }

    setSaving(true)
    setError(null)

    try {
      await saveTag({
        id: tagId,
        created_by: identity.created_by,
        creator_tag: identity.creator_tag,
        name: name.trim(),
        description,
        slug: slug.trim(),
        category: category ?? null,
        bg_color: bgColor.trim() || null,
        text_color: textColor.trim() || null,
        border_color: borderColor.trim() || null,
        wiki_slug: wikiSlug.trim() || null,
        sort_order: sortOrderNum,
        status: isPublished ? "active" : "hidden",
      })

      await clearDraftForOrigin("tag", resolveDraftUserId(session), originId)
      lastPersistedRef.current = stateSnapshot
      onDraftClear(originId)
      onSaved(tagId)
    } catch (err: any) {
      console.error("Save failed", err)
      if (err?.code === "23505") {
        setError("Ya existe una etiqueta con este slug.")
      } else {
        setError("Error al guardar. Inténtalo de nuevo.")
      }
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete() {
    try {
      await deleteTag(tagId)
      onDeleted(tagId)
    } catch (err) {
      console.error("Delete failed", err)
      setError("Error al eliminar.")
    }
  }

  return (
    <div className="tag-editor">
      <header className="tag-editor-header">
        <input
          type="text"
          className="tag-editor-name"
          placeholder="Nombre de la etiqueta"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </header>

      {error && <div className="tag-editor-error">{error}</div>}

      {/* ─── Live preview ─── */}
      <section className="tag-editor-preview">
        <span className="tag-editor-label">Vista previa</span>
        <div className="tag-editor-preview-body">
          <TagPreview
            name={name || "(sin nombre)"}
            slug={slug}
            category={category}
            bgColor={bgColor}
            textColor={textColor}
            borderColor={borderColor}
            value={previewValue || undefined}
            showTooltipContent
            description={description}
            hasWiki={!!wikiSlug.trim()}
          />

          <div className="tag-editor-preview-value">
            <label>
              <span>Probar valor:</span>
              <input
                type="text"
                value={previewValue}
                onChange={(e) => setPreviewValue(e.target.value)}
                placeholder="ej: -1 PE"
              />
            </label>
          </div>
        </div>
      </section>

      {/* ─── Fields ─── */}
      <div className="tag-editor-fields">
        <label className="tag-editor-field">
          <span>Slug</span>
          <div className="tag-editor-slug-row">
            <input
              type="text"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder="ej: fire_damage"
            />
            <button
              type="button"
              className="tag-editor-slug-auto"
              onClick={() => setSlug(autoSlug(name))}
              disabled={!name.trim()}
              title="Generar desde el nombre"
            >
              ↻
            </button>
          </div>
        </label>

        <label className="tag-editor-field">
          <span>Categoría</span>
          <select
            value={category ?? ""}
            onChange={(e) => setCategory(e.target.value || null)}
          >
            {categoryOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* ─── Colors ─── */}
      <div className="tag-editor-fields">
        <label className="tag-editor-field tag-editor-color-field">
          <span>Fondo</span>
          <div className="tag-editor-color-row">
            <span
              className="tag-editor-color-swatch"
              style={{ backgroundColor: effectiveBg }}
            />
            <input
              type="text"
              value={bgColor}
              onChange={(e) => setBgColor(e.target.value)}
              placeholder={preset.bg}
            />
            {bgColor && (
              <button
                type="button"
                className="tag-editor-color-clear"
                onClick={() => setBgColor("")}
                title="Usar default"
              >
                ×
              </button>
            )}
          </div>
        </label>

        <label className="tag-editor-field tag-editor-color-field">
          <span>Texto</span>
          <div className="tag-editor-color-row">
            <span
              className="tag-editor-color-swatch"
              style={{ backgroundColor: effectiveFg }}
            />
            <input
              type="text"
              value={textColor}
              onChange={(e) => setTextColor(e.target.value)}
              placeholder={preset.fg}
            />
            {textColor && (
              <button
                type="button"
                className="tag-editor-color-clear"
                onClick={() => setTextColor("")}
                title="Usar default"
              >
                ×
              </button>
            )}
          </div>
        </label>

        <label className="tag-editor-field tag-editor-color-field">
          <span>Borde</span>
          <div className="tag-editor-color-row">
            <span
              className="tag-editor-color-swatch tag-editor-color-swatch--border"
              style={{ backgroundColor: effectiveBorder }}
            />
            <input
              type="text"
              value={borderColor}
              onChange={(e) => setBorderColor(e.target.value)}
              placeholder={preset.border}
            />
            {borderColor && (
              <button
                type="button"
                className="tag-editor-color-clear"
                onClick={() => setBorderColor("")}
                title="Usar default"
              >
                ×
              </button>
            )}
          </div>
        </label>
      </div>

      {/* ─── Description (rich-text tooltip) ─── */}
      <div className="tag-editor-desc">
        <span className="tag-editor-label">Descripción (tooltip)</span>
        <RichTextEditor
          value={description}
          onChange={setDescription}
          placeholder="Texto que aparece al hacer hover…"
          minHeight={110}
        />
        <span className="tag-editor-hint">
          Admite negritas, cursivas y etiquetas insertadas con <code>+ tag</code>.
          Soporta <code>{"{value}"}</code> para interpolar el valor cuando se usa
          como <code>{"[[slug:valor]]"}</code>.
        </span>
      </div>

      {/* ─── Optional metadata ─── */}
      <div className="tag-editor-fields">
        <label className="tag-editor-field">
          <span>Wiki slug</span>
          <input
            type="text"
            value={wikiSlug}
            onChange={(e) => setWikiSlug(e.target.value)}
            placeholder="(opcional) página de wiki"
          />
        </label>

        <label className="tag-editor-field">
          <span>Orden</span>
          <input
            type="number"
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value)}
            placeholder="(auto)"
          />
        </label>
      </div>

      <footer className="tag-editor-footer">
        <label className="tag-editor-publish">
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
            className="tag-editor-delete"
            onClick={() => setConfirmDelete(true)}
          >
            Eliminar
          </button>
        )}

        <button
          type="button"
          className="tag-editor-save"
          onClick={handleSave}
          disabled={saving}
        >
          {saving ? "Saving…" : "Save"}
        </button>
      </footer>

      {confirmDelete && (
        <div className="tag-editor-confirm-backdrop">
          <div className="tag-editor-confirm">
            <p>¿Eliminar "{name}"?</p>
            <div className="tag-editor-confirm-btns">
              <button onClick={() => setConfirmDelete(false)}>
                Cancelar
              </button>
              <button
                className="tag-editor-confirm-danger"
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
