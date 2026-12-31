import { useEffect, useMemo, useState } from "react"
import type {
  FilterValue,
  Module,
  ModuleDraftPayload,
  DraftRecord,
} from "../../../../types/Types"
import SearchBar from "../../../ui/SearchBar"
import FilterPanel from "../../../ui/FilterPanel"
import ItemList from "../../../ui/ItemList"
import SortToggle from "../../../ui/SortToggle"
import { useSession } from "../../../../db/useSession"
import { useAdminModeStore } from "../../../../db/store/AdminModeStore"
import { useCatalogStore } from "../../../../db/store/CatalogStore"
import { useToastStore } from "../../../../db/store/ToastStore"
import { getCreatorIdentity } from "../../../../services/CreatorService"
import { fetchUserModules } from "../../../../services/ModuleService"
import { resolveModuleVariant } from "../../../../services/moduleVariants"
import {
  listDraftsOfType,
  resolveDraftUserId,
  saveDraft,
  clearDraftForOrigin,
} from "../../../../services/DraftService"
import ModuleItemCard from "../../Catalog/modules/ModuleItemCard"
import { buildModuleFilters } from "../../Catalog/modules/modulesConfig"
import ModuleEditor from "./ModuleEditor"
import "../../../styles/CatalogBrowser.scss"

type EditingTarget =
  | { kind: "none" }
  | { kind: "new" }
  | { kind: "module"; moduleId: string }

export default function ModuleStudioPage() {
  const { session, loading: sessionLoading } = useSession()
  const adminMode = useAdminModeStore((s) => s.adminMode)
  const identity = useMemo(
    () => getCreatorIdentity(session, adminMode),
    [session, adminMode]
  )
  const userId = resolveDraftUserId(session)

  const loadCatalogs = useCatalogStore((s) => s.loadCatalogs)
  const catalogLoaded = useCatalogStore((s) => s.loaded)
  const moduleToCatalogs = useCatalogStore((s) => s.moduleToCatalogs)
  const coresByCatalog = useCatalogStore((s) => s.coresByCatalog)

  const [modules, setModules] = useState<Module[]>([])
  const [drafts, setDrafts] = useState<DraftRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  const [editing, setEditing] = useState<EditingTarget>({ kind: "none" })

  const [search, setSearch] = useState("")
  const [sortMode, setSortMode] = useState("tier")
  const [activeFilters, setActiveFilters] = useState<
    Record<string, FilterValue[]>
  >({})

  const filters = useMemo(() => buildModuleFilters(), [])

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
      fetchUserModules(identity.created_by),
      listDraftsOfType("module", userId),
    ])
      .then(([modData, draftData]) => {
        setModules(modData)
        setDrafts(draftData)
        setLoading(false)
      })
      .catch((err) => {
        console.error(err)
        setError("No se pudieron cargar tus módulos.")
        setLoading(false)
      })
  }, [identity.created_by, userId, reloadKey, session])

  const moduleDrafts = useMemo(() => {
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

  const allListItems: Module[] = useMemo(() => {
    const items: Module[] = []

    if (newDraft) {
      // Pass null as origin so `created_by` = "draft" (renders without a
      // creator badge since we hide it for isDraft items anyway).
      items.push(draftToModule(newDraft.payload as ModuleDraftPayload, null))
    }

    for (const mod of modules) {
      const modDraft = moduleDrafts.get(mod.id)
      if (modDraft) {
        items.push(
          draftToModule(modDraft.payload as ModuleDraftPayload, mod.id)
        )
      } else {
        items.push(mod)
      }
    }

    return items
  }, [newDraft, moduleDrafts, modules])

  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase()
    const filtered = allListItems.filter((m) => {
      if (
        q &&
        !m.name.toLowerCase().includes(q) &&
        !m.description.toLowerCase().includes(q)
      ) {
        return false
      }
      for (const filter of filters) {
        const values = activeFilters[filter.key]
        if (values && values.length > 0) {
          if (!filter.match(m, values, moduleToCatalogs)) return false
        }
      }
      return true
    })
    return filtered.sort((a, b) => {
      if (sortMode === "name") return a.name.localeCompare(b.name)
      const tierOrder = resolveModuleVariant(a, a.origin_catalog_id ?? null).tier - resolveModuleVariant(b, b.origin_catalog_id ?? null).tier
      if (tierOrder) return tierOrder
      const coreName = (module: Module) => {
        const catalogId = module.origin_catalog_id ?? (moduleToCatalogs[module.id] ?? [])[0]?.id
        return catalogId ? coresByCatalog[catalogId]?.[0]?.name ?? "\uffff" : "\uffff"
      }
      return coreName(a).localeCompare(coreName(b)) || a.name.localeCompare(b.name)
    })
  }, [allListItems, search, activeFilters, filters, moduleToCatalogs, coresByCatalog, sortMode])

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

  const handleSelect = (item: Module) => {
    if (item.isDraft) {
      if (
        newDraft &&
        (newDraft.payload as ModuleDraftPayload).moduleId === item.id
      ) {
        setEditing({ kind: "new" })
        return
      }
      setEditing({ kind: "module", moduleId: item.id })
      return
    }
    setEditing({ kind: "module", moduleId: item.id })
  }

  const handleDraftSave = async (
    payload: ModuleDraftPayload,
    originId: string | null
  ) => {
    await saveDraft("module", userId, originId, payload)
    setDrafts(await listDraftsOfType("module", userId))
  }

  const handleDraftClear = async (originId: string | null) => {
    await clearDraftForOrigin("module", userId, originId)
    setDrafts(await listDraftsOfType("module", userId))
  }

  const refreshAfterSave = async () => {
    try {
      const [modData, draftData] = await Promise.all([
        fetchUserModules(identity.created_by),
        listDraftsOfType("module", userId),
      ])
      setModules(modData)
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
        ? (newDraft.payload as ModuleDraftPayload)
        : undefined
      return {
        key: "new",
        originId: null,
        initialData: undefined,
        draftPayload: payload,
      }
    }

    const mod = modules.find((m) => m.id === editing.moduleId)
    const modDraft = moduleDrafts.get(editing.moduleId)
    const draftPayload = modDraft
      ? (modDraft.payload as ModuleDraftPayload)
      : undefined

    return {
      key: editing.moduleId,
      originId: editing.moduleId,
      initialData: mod,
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
          Inicia sesión para crear y editar tus módulos.
        </div>
      </main>
    )
  }

  return (
    <main className="catalog-browser module-studio">
      <header className="catalog-browser-header">
        <h1>Module Studio</h1>
      </header>

      <div className="catalog-browser-layout">
        <section className="catalog-browser-left">
          <SearchBar
            value={search}
            onChange={setSearch}
            placeholder="Buscar módulos…"
            trailing={<SortToggle modes={[{ key: "tier", label: "Tier" }, { key: "name", label: "Alfabético" }]} currentKey={sortMode} onChange={setSortMode} />}
          />

          <FilterPanel
            filters={filters}
            items={allListItems}
            active={activeFilters}
            onToggle={handleToggleFilter}
            onClear={() => setActiveFilters({})}
            context={moduleToCatalogs}
          />

          <button
            type="button"
            className="studio-add-btn"
            onClick={handleNew}
          >
            + Nuevo módulo
          </button>

          <ItemList
            items={visibleItems}
            loading={loading}
            error={error}
            getId={(m) => m.id}
            selectedId={
              editing.kind === "new"
                ? newDraft
                  ? (newDraft.payload as ModuleDraftPayload).moduleId
                  : null
                : editing.kind === "module"
                ? editing.moduleId
                : null
            }
            onSelect={handleSelect}
            ItemCard={ModuleItemCard}
            emptyMessage="No tienes módulos creados todavía."
            groupBy={() => null}
          />
        </section>

        <section className="catalog-browser-right">
          {editorProps === null ? (
            <div className="detail-panel is-empty">
              <p>Selecciona un módulo o crea uno nuevo.</p>
            </div>
          ) : (
            <ModuleEditor
              key={editorProps.key}
              initialData={editorProps.initialData}
              draftPayload={editorProps.draftPayload}
              originId={editorProps.originId}
              onSaved={async () => {
                setEditing({ kind: "none" })
                await refreshAfterSave()
                setReloadKey((k) => k + 1)
                useToastStore.getState().push("¡Módulo guardado!", "success")
              }}
              onDeleted={async () => {
                setEditing({ kind: "none" })
                await refreshAfterSave()
                setReloadKey((k) => k + 1)
                useToastStore.getState().push("Módulo eliminado.", "info")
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

function draftToModule(
  payload: ModuleDraftPayload,
  originId: string | null
): Module {
  // Reconstruct the tags array from typed fields — mirrors
  // `ModuleEditor.buildTags()`. Without this the list card shows
  // no tags for any module with an in-progress draft.
  const tags: string[] = []
  if (payload.moduleType === "effect" && payload.element) {
    tags.push(payload.element)
  }
  if (payload.moduleType === "range" && payload.rangeType) {
    tags.push(payload.rangeType)
  }
  if (payload.moduleType === "special") {
    if (payload.timing) tags.push(payload.timing)
  }

  return {
    id: payload.moduleId,
    created_by: originId ?? "draft",
    name: payload.name,
    description: payload.description,
    contentType: "module",
    tags: Array.from(new Set(tags)),
    tier: payload.tier,
    module_type: payload.moduleType,
    icon: payload.icon,
    icon_tint: true,
    range_type: payload.rangeType || undefined,
    range_value: payload.rangeValue || undefined,
    duration: payload.duration || undefined,
    element: (payload.element as any) || undefined,
    timing: (payload.timing as any) || undefined,
    status: payload.isPublished ? "active" : "hidden",
    isDraft: true,
  }
}