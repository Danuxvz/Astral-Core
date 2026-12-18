import { useEffect, useMemo, useState } from "react"
import type {
  FilterValue,
  Tag,
  TagDraftPayload,
  DraftRecord,
} from "../../../../types/Types"
import SearchBar from "../../../ui/SearchBar"
import FilterPanel from "../../../ui/FilterPanel"
import ItemList from "../../../ui/ItemList"
import { useSession } from "../../../../db/useSession"
import { useAdminModeStore } from "../../../../db/store/AdminModeStore"
import { useToastStore } from "../../../../db/store/ToastStore"
import { getCreatorIdentity } from "../../../../services/CreatorService"
import { fetchUserTags } from "../../../../services/TagService"
import {
  listDraftsOfType,
  resolveDraftUserId,
  saveDraft,
  clearDraftForOrigin,
} from "../../../../services/DraftService"
import TagItemCard from "./TagItemCard"
import { buildTagFilters } from "./tagFilters"
import TagEditor from "./TagEditor"
import "../../../styles/CatalogBrowser.scss"

type EditingTarget =
  | { kind: "none" }
  | { kind: "new" }
  | { kind: "tag"; tagId: string }

export default function TagStudioPage() {
  const { session, loading: sessionLoading } = useSession()
  const adminMode = useAdminModeStore((s) => s.adminMode)
  const identity = useMemo(
    () => getCreatorIdentity(session, adminMode),
    [session, adminMode]
  )
  const userId = resolveDraftUserId(session)

  const [tags, setTags] = useState<Tag[]>([])
  const [drafts, setDrafts] = useState<DraftRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  const [editing, setEditing] = useState<EditingTarget>({ kind: "none" })

  const [search, setSearch] = useState("")
  const [activeFilters, setActiveFilters] = useState<
    Record<string, FilterValue[]>
  >({})

  const filters = useMemo(() => buildTagFilters(), [])

  useEffect(() => {
    if (!session) {
      setLoading(false)
      return
    }
    setLoading(true)
    Promise.all([
      fetchUserTags(identity.created_by),
      listDraftsOfType("tag", userId),
    ])
      .then(([tagData, draftData]) => {
        setTags(tagData)
        setDrafts(draftData)
        setLoading(false)
      })
      .catch((err) => {
        console.error(err)
        setError("No se pudieron cargar tus etiquetas.")
        setLoading(false)
      })
  }, [identity.created_by, userId, reloadKey, session])

  const tagDrafts = useMemo(() => {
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

  const allListItems: Tag[] = useMemo(() => {
    const items: Tag[] = []

    if (newDraft) {
      items.push(draftToTag(newDraft.payload as TagDraftPayload, null))
    }

    for (const tag of tags) {
      const tagDraft = tagDrafts.get(tag.id)
      if (tagDraft) {
        items.push(draftToTag(tagDraft.payload as TagDraftPayload, tag.id))
      } else {
        items.push(tag)
      }
    }

    return items
  }, [newDraft, tagDrafts, tags])

  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase()
    return allListItems.filter((t) => {
      if (
        q &&
        !t.name.toLowerCase().includes(q) &&
        !t.slug.toLowerCase().includes(q) &&
        !t.description.toLowerCase().includes(q)
      ) {
        return false
      }
      for (const filter of filters) {
        const values = activeFilters[filter.key]
        if (values && values.length > 0) {
          if (!filter.match(t, values, undefined)) return false
        }
      }
      return true
    })
  }, [allListItems, search, activeFilters, filters])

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

  const handleSelect = (item: Tag) => {
    if (item.isDraft) {
      if (
        newDraft &&
        (newDraft.payload as TagDraftPayload).tagId === item.id
      ) {
        setEditing({ kind: "new" })
        return
      }
      setEditing({ kind: "tag", tagId: item.id })
      return
    }
    setEditing({ kind: "tag", tagId: item.id })
  }

  const handleDraftSave = async (
    payload: TagDraftPayload,
    originId: string | null
  ) => {
    await saveDraft("tag", userId, originId, payload)
    setDrafts(await listDraftsOfType("tag", userId))
  }

  const handleDraftClear = async (originId: string | null) => {
    await clearDraftForOrigin("tag", userId, originId)
    setDrafts(await listDraftsOfType("tag", userId))
  }

  const refreshAfterSave = async () => {
    try {
      const [tagData, draftData] = await Promise.all([
        fetchUserTags(identity.created_by),
        listDraftsOfType("tag", userId),
      ])
      setTags(tagData)
      setDrafts(draftData)
    } catch (err) {
      console.error("Refresh after save failed:", err)
    }
  }

  const editorProps = (() => {
    if (editing.kind === "none") return null

    if (editing.kind === "new") {
      const payload = newDraft
        ? (newDraft.payload as TagDraftPayload)
        : undefined
      return {
        key: "new",
        originId: null,
        initialData: undefined,
        draftPayload: payload,
      }
    }

    const tag = tags.find((t) => t.id === editing.tagId)
    const tagDraft = tagDrafts.get(editing.tagId)
    const draftPayload = tagDraft
      ? (tagDraft.payload as TagDraftPayload)
      : undefined

    return {
      key: editing.tagId,
      originId: editing.tagId,
      initialData: tag,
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
          Inicia sesión para crear y editar etiquetas.
        </div>
      </main>
    )
  }

  return (
    <main className="catalog-browser tag-studio">
      <header className="catalog-browser-header">
        <h1>Etiquetas</h1>
        <p>Etiquetas que has creado.</p>
      </header>

      <div className="catalog-browser-layout">
        <section className="catalog-browser-left">
          <SearchBar
            value={search}
            onChange={setSearch}
            placeholder="Buscar etiquetas…"
          />

          <FilterPanel
            filters={filters}
            items={allListItems}
            active={activeFilters}
            onToggle={handleToggleFilter}
            onClear={() => setActiveFilters({})}
            context={undefined}
          />

          <button
            type="button"
            className="studio-add-btn"
            onClick={handleNew}
          >
            + Nueva etiqueta
          </button>

          <ItemList
            items={visibleItems}
            loading={loading}
            error={error}
            getId={(t) => t.id}
            selectedId={
              editing.kind === "new"
                ? newDraft
                  ? (newDraft.payload as TagDraftPayload).tagId
                  : null
                : editing.kind === "tag"
                ? editing.tagId
                : null
            }
            onSelect={handleSelect}
            ItemCard={TagItemCard}
            emptyMessage="No tienes etiquetas creadas todavía."
            groupBy={() => null}
          />
        </section>

        <section className="catalog-browser-right">
          {editorProps === null ? (
            <div className="detail-panel is-empty">
              <p>Selecciona una etiqueta o crea una nueva.</p>
            </div>
          ) : (
            <TagEditor
              key={editorProps.key}
              initialData={editorProps.initialData}
              draftPayload={editorProps.draftPayload}
              originId={editorProps.originId}
              onSaved={async () => {
                setEditing({ kind: "none" })
                await refreshAfterSave()
                setReloadKey((k) => k + 1)
                useToastStore
                  .getState()
                  .push("¡Etiqueta guardada!", "success")
              }}
              onDeleted={async () => {
                setEditing({ kind: "none" })
                await refreshAfterSave()
                setReloadKey((k) => k + 1)
                useToastStore.getState().push("Etiqueta eliminada.", "info")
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

function draftToTag(
  payload: TagDraftPayload,
  originId: string | null
): Tag {
  return {
    id: payload.tagId,
    created_by: originId ?? "draft",
    name: payload.name,
    description: payload.description,
    slug: payload.slug,
    category: payload.category,
    bg_color: payload.bgColor || null,
    text_color: payload.textColor || null,
    border_color: payload.borderColor || null,
    wiki_slug: payload.wikiSlug || null,
    sort_order: payload.sortOrder.trim()
      ? Number(payload.sortOrder)
      : undefined,
    status: payload.isPublished ? "active" : "hidden",
    isDraft: true,
  }
}