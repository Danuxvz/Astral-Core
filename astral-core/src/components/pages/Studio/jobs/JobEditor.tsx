import { useEffect, useMemo, useRef, useState } from "react"
import type {
  Job,
  JobDraftPayload,
} from "../../../../types/Types"
import { useSession } from "../../../../db/useSession"
import { useCatalogStore } from "../../../../db/store/CatalogStore"
import { useAdminModeStore } from "../../../../db/store/AdminModeStore"
import { getCreatorIdentity } from "../../../../services/CreatorService"
import { saveJob, deleteJob } from "../../../../services/JobService"
import {
  resolveDraftUserId,
  clearDraftForOrigin,
} from "../../../../services/DraftService"
import RichTextEditor from "../../../ui/RichTextEditor"
import "../../../styles/JobEditor.scss"

interface JobEditorProps {
  initialData?: Job
  draftPayload?: JobDraftPayload
  originId: string | null
  onSaved: (id: string) => void
  onDeleted: (id: string) => void
  onDraftSave: (payload: JobDraftPayload, originId: string | null) => void
  onDraftClear: (originId: string | null) => void
}

export default function JobEditor({
  initialData,
  draftPayload,
  originId,
  onSaved,
  onDeleted,
  onDraftSave,
  onDraftClear,
}: JobEditorProps) {
  const { session } = useSession()
  const adminMode = useAdminModeStore((s) => s.adminMode)
  const identity = useMemo(
    () => getCreatorIdentity(session, adminMode),
    [session, adminMode]
  )

  // ─── Seed ────────────────────────────────────────────────
  const seeded = useMemo(() => {
    if (draftPayload) {
      return {
        jobId: draftPayload.jobId,
        name: draftPayload.name,
        description: draftPayload.description,
        effects: draftPayload.effects,
        expert: draftPayload.expert,
        catalogId: draftPayload.catalogId,
        isPublished: draftPayload.isPublished,
      }
    }
    if (initialData) {
      return {
        jobId: initialData.id,
        name: initialData.name,
        description: initialData.description,
        effects: initialData.effects,
        expert: initialData.expert,
        catalogId: initialData.catalog_id ?? null,
        isPublished: initialData.status !== "hidden",
      }
    }
    return {
      jobId: crypto.randomUUID(),
      name: "",
      description: "",
      effects: "",
      expert: false,
      catalogId: null as string | null,
      isPublished: true,
    }
  }, [initialData, draftPayload])

  const [jobId] = useState(seeded.jobId)
  const [name, setName] = useState(seeded.name)
  const [description, setDescription] = useState(seeded.description)
  const [effects, setEffects] = useState(seeded.effects)
  const [expert, setExpert] = useState(seeded.expert)
  const [catalogId, setCatalogId] = useState<string | null>(seeded.catalogId)
  const [isPublished, setIsPublished] = useState(seeded.isPublished)

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  // ─── Loads ───────────────────────────────────────────────
  const catalogLoaded = useCatalogStore((s) => s.loaded)
  const loadCatalogs = useCatalogStore((s) => s.loadCatalogs)
  const catalogs = useCatalogStore((s) => s.catalogs)

  useEffect(() => {
    if (!catalogLoaded) loadCatalogs()
  }, [catalogLoaded, loadCatalogs])

  // ─── Draft persistence ───────────────────────────────────
  const stateSnapshot = useMemo(
    () =>
      JSON.stringify({
        name,
        description,
        effects,
        expert,
        catalogId,
        isPublished,
      }),
    [name, description, effects, expert, catalogId, isPublished]
  )

  const lastPersistedRef = useRef(stateSnapshot)

  const latestStateRef = useRef<JobDraftPayload>({
    jobId,
    name,
    description,
    effects,
    expert,
    catalogId,
    isPublished,
  })

  useEffect(() => {
    latestStateRef.current = {
      jobId,
      name,
      description,
      effects,
      expert,
      catalogId,
      isPublished,
    }
  }, [jobId, name, description, effects, expert, catalogId, isPublished])

  // On unmount: persist draft ONLY if state actually changed.
  // Field list and order must match `stateSnapshot` exactly, and
  // `jobId` must be excluded (it's not in stateSnapshot).
  useEffect(() => {
    return () => {
      const currentSnapshot = JSON.stringify({
        name: latestStateRef.current.name,
        description: latestStateRef.current.description,
        effects: latestStateRef.current.effects,
        expert: latestStateRef.current.expert,
        catalogId: latestStateRef.current.catalogId,
        isPublished: latestStateRef.current.isPublished,
      })
      if (currentSnapshot === lastPersistedRef.current) return

      const payload = latestStateRef.current
      const hasContent =
        payload.name.trim() !== "" ||
        payload.description.trim() !== "" ||
        payload.effects.trim() !== ""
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

    setSaving(true)
    setError(null)

    try {
      await saveJob({
        id: jobId,
        created_by: identity.created_by,
        creator_tag: identity.creator_tag,
        name: name.trim(),
        description,
        effects,
        expert,
        catalog_id: catalogId,
        status: isPublished ? "active" : "hidden",
      })

      await clearDraftForOrigin("job", resolveDraftUserId(session), originId)
      lastPersistedRef.current = stateSnapshot
      onDraftClear(originId)
      onSaved(jobId)
    } catch (err) {
      console.error("Save failed", err)
      setError("Error al guardar. Inténtalo de nuevo.")
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete() {
    try {
      await deleteJob(jobId)
      onDeleted(jobId)
    } catch (err) {
      console.error("Delete failed", err)
      setError("Error al eliminar.")
    }
  }

  return (
    <div className="job-editor">
      <header className="job-editor-header">
        <input
          type="text"
          className="job-editor-name"
          placeholder="Nombre del oficio"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </header>

      {error && <div className="job-editor-error">{error}</div>}

      <div className="job-editor-fields">
        <label className="job-editor-field">
          <span>Constelación</span>
          <select
            value={catalogId ?? ""}
            onChange={(e) => setCatalogId(e.target.value || null)}
          >
            <option value="">— Sin constelación —</option>
            {catalogs.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>

        <label className="job-editor-checkbox">
          <input
            type="checkbox"
            checked={expert}
            onChange={(e) => setExpert(e.target.checked)}
          />
          <span>Oficio experto</span>
        </label>
      </div>

      <div className="job-editor-desc">
        <span className="job-editor-label">Descripción</span>
        <RichTextEditor
          value={description}
          onChange={setDescription}
          placeholder="Describe el oficio…"
          minHeight={100}
        />
      </div>

      <div className="job-editor-desc">
        <span className="job-editor-label">Efecto</span>
        <RichTextEditor
          value={effects}
          onChange={setEffects}
          placeholder="Efecto mecánico del oficio…"
          minHeight={100}
        />
      </div>

      <footer className="job-editor-footer">
        <label className="job-editor-publish">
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
            className="job-editor-delete"
            onClick={() => setConfirmDelete(true)}
          >
            Eliminar
          </button>
        )}

        <button
          type="button"
          className="job-editor-save"
          onClick={handleSave}
          disabled={saving}
        >
          {saving ? "Saving…" : "Save"}
        </button>
      </footer>

      {confirmDelete && (
        <div className="job-editor-confirm-backdrop">
          <div className="job-editor-confirm">
            <p>¿Eliminar "{name}"?</p>
            <div className="job-editor-confirm-btns">
              <button onClick={() => setConfirmDelete(false)}>
                Cancelar
              </button>
              <button
                className="job-editor-confirm-danger"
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