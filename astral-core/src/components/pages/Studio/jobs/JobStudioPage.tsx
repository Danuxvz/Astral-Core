import { useEffect, useMemo, useState } from "react"
import type {
  FilterValue,
  Job,
  JobDraftPayload,
  DraftRecord,
} from "../../../../types/Types"
import SearchBar from "../../../ui/SearchBar"
import FilterPanel from "../../../ui/FilterPanel"
import ItemList from "../../../ui/ItemList"
import { useSession } from "../../../../db/useSession"
import { useAdminModeStore } from "../../../../db/store/AdminModeStore"
import { useCatalogStore } from "../../../../db/store/CatalogStore"
import { useToastStore } from "../../../../db/store/ToastStore"
import { getCreatorIdentity } from "../../../../services/CreatorService"
import { fetchUserJobs } from "../../../../services/JobService"
import {
  listDraftsOfType,
  resolveDraftUserId,
  saveDraft,
  clearDraftForOrigin,
} from "../../../../services/DraftService"
import JobItemCard from "../../Catalog/jobs/JobItemCard"
import { buildJobFilters } from "../../Catalog/jobs/jobsConfig"
import JobEditor from "./JobEditor"
import "../../../styles/CatalogBrowser.scss"

type EditingTarget =
  | { kind: "none" }
  | { kind: "new" }
  | { kind: "job"; jobId: string }

export default function JobStudioPage() {
  const { session, loading: sessionLoading } = useSession()
  const adminMode = useAdminModeStore((s) => s.adminMode)
  const identity = useMemo(
    () => getCreatorIdentity(session, adminMode),
    [session, adminMode]
  )
  const userId = resolveDraftUserId(session)

  const loadCatalogs = useCatalogStore((s) => s.loadCatalogs)
  const catalogLoaded = useCatalogStore((s) => s.loaded)
  const catalogById = useCatalogStore((s) => s.catalogById)

  const [jobs, setJobs] = useState<Job[]>([])
  const [drafts, setDrafts] = useState<DraftRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  const [editing, setEditing] = useState<EditingTarget>({ kind: "none" })

  const [search, setSearch] = useState("")
  const [activeFilters, setActiveFilters] = useState<
    Record<string, FilterValue[]>
  >({})

  const filters = useMemo(() => buildJobFilters(), [])

  useEffect(() => {
    if (!catalogLoaded) loadCatalogs()
  }, [catalogLoaded, loadCatalogs])

  useEffect(() => {
    if (!session) {
      setLoading(false)
      return
    }
    setLoading(true)
    Promise.all([
      fetchUserJobs(identity.created_by),
      listDraftsOfType("job", userId),
    ])
      .then(([jobData, draftData]) => {
        setJobs(jobData)
        setDrafts(draftData)
        setLoading(false)
      })
      .catch((err) => {
        console.error(err)
        setError("No se pudieron cargar tus oficios.")
        setLoading(false)
      })
  }, [identity.created_by, userId, reloadKey, session])

  const jobDrafts = useMemo(() => {
    const m = new Map<string, DraftRecord>()
    for (const d of drafts) {
      if (d.published_id) m.set(d.published_id, d)
    }
    return m
  }, [drafts])

  const newDraft = useMemo(
    () => drafts.find((d) => d.published_id === null) ?? null,
    [drafts]
  )

  const allListItems: Job[] = useMemo(() => {
    const items: Job[] = []

    if (newDraft) {
      items.push(draftToJob(newDraft.payload as JobDraftPayload, null))
    }

    for (const job of jobs) {
      const jobDraft = jobDrafts.get(job.id)
      if (jobDraft) {
        items.push(draftToJob(jobDraft.payload as JobDraftPayload, job.id))
      } else {
        items.push(job)
      }
    }

    return items
  }, [newDraft, jobDrafts, jobs])

  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase()
    return allListItems.filter((j) => {
      if (
        q &&
        !j.name.toLowerCase().includes(q) &&
        !j.description.toLowerCase().includes(q) &&
        !j.effects.toLowerCase().includes(q)
      ) {
        return false
      }
      for (const filter of filters) {
        const values = activeFilters[filter.key]
        if (values && values.length > 0) {
          if (!filter.match(j, values, catalogById)) return false
        }
      }
      return true
    })
  }, [allListItems, search, activeFilters, filters, catalogById])

  const handleToggleFilter = (key: string, value: FilterValue) => {
    setActiveFilters((prev) => {
      const current = prev[key] ?? []
      const exists = current.includes(value)
      const next = exists
        ? current.filter((v) => v !== value)
        : [...current, value]
      return { ...prev, [key]: next }
    })
  }

  const handleNew = () => setEditing({ kind: "new" })

  const handleSelect = (item: Job) => {
    if (item.isDraft) {
      if (
        newDraft &&
        (newDraft.payload as JobDraftPayload).jobId === item.id
      ) {
        setEditing({ kind: "new" })
        return
      }
      setEditing({ kind: "job", jobId: item.id })
      return
    }
    setEditing({ kind: "job", jobId: item.id })
  }

  const handleDraftSave = async (
    payload: JobDraftPayload,
    originId: string | null
  ) => {
    await saveDraft("job", userId, originId, payload)
    setDrafts(await listDraftsOfType("job", userId))
  }

  const handleDraftClear = async (originId: string | null) => {
    await clearDraftForOrigin("job", userId, originId)
    setDrafts(await listDraftsOfType("job", userId))
  }

  const refreshAfterSave = async () => {
    try {
      const [jobData, draftData] = await Promise.all([
        fetchUserJobs(identity.created_by),
        listDraftsOfType("job", userId),
      ])
      setJobs(jobData)
      setDrafts(draftData)
      await loadCatalogs(true)
    } catch (err) {
      console.error("Refresh after save failed:", err)
    }
  }

  const editorProps = (() => {
    if (editing.kind === "none") return null

    if (editing.kind === "new") {
      const payload = newDraft
        ? (newDraft.payload as JobDraftPayload)
        : undefined
      return {
        key: "new",
        originId: null,
        initialData: undefined,
        draftPayload: payload,
      }
    }

    const job = jobs.find((j) => j.id === editing.jobId)
    const jobDraft = jobDrafts.get(editing.jobId)
    const draftPayload = jobDraft
      ? (jobDraft.payload as JobDraftPayload)
      : undefined

    return {
      key: editing.jobId,
      originId: editing.jobId,
      initialData: job,
      draftPayload,
    }
  })()

  if (sessionLoading) {
    return (
      <main className="catalog-browser">
        <div className="item-list-state">Cargando…</div>
      </main>
    )
  }

  if (!session) {
    return (
      <main className="catalog-browser">
        <div className="item-list-state">
          Inicia sesión para crear y editar tus oficios.
        </div>
      </main>
    )
  }

  return (
    <main className="catalog-browser job-studio">
      <header className="catalog-browser-header">
        <h1>Mis Oficios</h1>
        <p>Oficios que has creado.</p>
      </header>

      <div className="catalog-browser-layout">
        <section className="catalog-browser-left">
          <SearchBar
            value={search}
            onChange={setSearch}
            placeholder="Buscar oficios…"
          />

          <FilterPanel
            filters={filters}
            items={allListItems}
            active={activeFilters}
            onToggle={handleToggleFilter}
            onClear={() => setActiveFilters({})}
            context={catalogById}
          />

          <button
            type="button"
            className="studio-add-btn"
            onClick={handleNew}
          >
            + Nuevo oficio
          </button>

          <ItemList
            items={visibleItems}
            loading={loading}
            error={error}
            getId={(j) => j.id}
            selectedId={
              editing.kind === "new"
                ? newDraft
                  ? (newDraft.payload as JobDraftPayload).jobId
                  : null
                : editing.kind === "job"
                ? editing.jobId
                : null
            }
            onSelect={handleSelect}
            ItemCard={JobItemCard}
            emptyMessage="No tienes oficios creados todavía."
            groupBy={() => null}
          />
        </section>

        <section className="catalog-browser-right">
          {editorProps === null ? (
            <div className="detail-panel is-empty">
              <p>Selecciona un oficio o crea uno nuevo.</p>
            </div>
          ) : (
            <JobEditor
              key={editorProps.key}
              initialData={editorProps.initialData}
              draftPayload={editorProps.draftPayload}
              originId={editorProps.originId}
              onSaved={async () => {
                setEditing({ kind: "none" })
                await refreshAfterSave()
                setReloadKey((k) => k + 1)
                useToastStore.getState().push("¡Oficio guardado!", "success")
              }}
              onDeleted={async () => {
                setEditing({ kind: "none" })
                await refreshAfterSave()
                setReloadKey((k) => k + 1)
                useToastStore.getState().push("Oficio eliminado.", "info")
              }}
              onDraftSave={handleDraftSave}
              onDraftClear={handleDraftClear}
            />
          )}
        </section>
      </div>
    </main>
  )
}

/* ─── Helpers ──────────────────────────────────────────────── */

function draftToJob(
  payload: JobDraftPayload,
  originId: string | null
): Job {
  return {
    id: payload.jobId,
    created_by: originId ?? "draft",
    name: payload.name,
    description: payload.description,
    contentType: "job",
    effects: payload.effects,
    expert: payload.expert,
    catalog_id: payload.catalogId,
    status: payload.isPublished ? "active" : "hidden",
    isDraft: true,
  }
}