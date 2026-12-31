import { useEffect, useMemo, useState } from "react"
import type {
  FilterValue,
  Perk,
  PerkDraftPayload,
  DraftRecord,
  AstralCore,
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
import { fetchUserPerks } from "../../../../services/PerkService"
import {
  listDraftsOfType,
  resolveDraftUserId,
  saveDraft,
  clearDraftForOrigin,
} from "../../../../services/DraftService"
import PerkItemCard from "../../Catalog/perks/PerkItemCard"
import { buildPerkFilters } from "./perkFilters"
import PerkEditor from "./PerkEditor"
import "../../../styles/CatalogBrowser.scss"

type EditingTarget =
  | { kind: "none" }
  | { kind: "new" }
  | { kind: "perk"; perkId: string }

export default function PerkStudioPage() {
  const { session, loading: sessionLoading } = useSession()
  const adminMode = useAdminModeStore((s) => s.adminMode)
  const identity = useMemo(
    () => getCreatorIdentity(session, adminMode),
    [session, adminMode]
  )
  const userId = resolveDraftUserId(session)

  const loadCatalogs = useCatalogStore((s) => s.loadCatalogs)
  const catalogLoaded = useCatalogStore((s) => s.loaded)
  const astralCoreById = useCatalogStore((s) => s.astralCoreById)

  const [perks, setPerks] = useState<Perk[]>([])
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

  const filters = useMemo(() => buildPerkFilters(), [])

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
      fetchUserPerks(identity.created_by),
      listDraftsOfType("perk", userId),
    ])
      .then(([perkData, draftData]) => {
        setPerks(perkData)
        setDrafts(draftData)
        setLoading(false)
      })
      .catch((err) => {
        console.error(err)
        setError("No se pudieron cargar tus perks.")
        setLoading(false)
      })
  }, [identity.created_by, userId, reloadKey, session])

  const perkDrafts = useMemo(() => {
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

  const allListItems: Perk[] = useMemo(() => {
    const items: Perk[] = []

    if (newDraft) {
      items.push(draftToPerk(newDraft.payload as PerkDraftPayload, null))
    }

    for (const perk of perks) {
      const perkDraft = perkDrafts.get(perk.id)
      if (perkDraft) {
        items.push(
          draftToPerk(perkDraft.payload as PerkDraftPayload, perk.id)
        )
      } else {
        items.push(perk)
      }
    }

    return items
  }, [newDraft, perkDrafts, perks])

  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase()
    const filtered = allListItems.filter((p) => {
      if (
        q &&
        !p.name.toLowerCase().includes(q) &&
        !p.description.toLowerCase().includes(q)
      ) {
        return false
      }
      for (const filter of filters) {
        const values = activeFilters[filter.key]
        if (values && values.length > 0) {
          if (
            !filter.match(
              p,
              values,
              astralCoreById as Record<string, AstralCore>
            )
          )
            return false
        }
      }
      return true
    })
    return filtered.sort((a, b) => {
      if (sortMode === "name") return a.name.localeCompare(b.name)
      const tierOrder = (Number(a.tier) || 0) - (Number(b.tier) || 0)
      if (tierOrder) return tierOrder
      const aCore = a.astral_core_id ? astralCoreById[a.astral_core_id]?.name ?? "" : ""
      const bCore = b.astral_core_id ? astralCoreById[b.astral_core_id]?.name ?? "" : ""
      return aCore.localeCompare(bCore) || a.name.localeCompare(b.name)
    })
  }, [allListItems, search, activeFilters, filters, astralCoreById, sortMode])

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

  const handleSelect = (item: Perk) => {
    if (item.isDraft) {
      if (
        newDraft &&
        (newDraft.payload as PerkDraftPayload).perkId === item.id
      ) {
        setEditing({ kind: "new" })
        return
      }
      setEditing({ kind: "perk", perkId: item.id })
      return
    }
    setEditing({ kind: "perk", perkId: item.id })
  }

  const handleDraftSave = async (
    payload: PerkDraftPayload,
    originId: string | null
  ) => {
    await saveDraft("perk", userId, originId, payload)
    setDrafts(await listDraftsOfType("perk", userId))
  }

  const handleDraftClear = async (originId: string | null) => {
    await clearDraftForOrigin("perk", userId, originId)
    setDrafts(await listDraftsOfType("perk", userId))
  }

  const refreshAfterSave = async () => {
    try {
      const [perkData, draftData] = await Promise.all([
        fetchUserPerks(identity.created_by),
        listDraftsOfType("perk", userId),
      ])
      setPerks(perkData)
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
        ? (newDraft.payload as PerkDraftPayload)
        : undefined
      return {
        key: "new",
        originId: null,
        initialData: undefined,
        draftPayload: payload,
      }
    }

    const perk = perks.find((p) => p.id === editing.perkId)
    const perkDraft = perkDrafts.get(editing.perkId)
    const draftPayload = perkDraft
      ? (perkDraft.payload as PerkDraftPayload)
      : undefined

    return {
      key: editing.perkId,
      originId: editing.perkId,
      initialData: perk,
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
          Inicia sesión para crear y editar tus perks.
        </div>
      </main>
    )
  }

  return (
    <main className="catalog-browser perk-studio">
      <header className="catalog-browser-header">
        <h1>Perks Studio</h1>
      </header>

      <div className="catalog-browser-layout">
        <section className="catalog-browser-left">
          <SearchBar
            value={search}
            onChange={setSearch}
            placeholder="Buscar perks…"
            trailing={<SortToggle modes={[{ key: "tier", label: "Tier" }, { key: "name", label: "Alfabético" }]} currentKey={sortMode} onChange={setSortMode} />}
          />

          <FilterPanel
            filters={filters}
            items={allListItems}
            active={activeFilters}
            onToggle={handleToggleFilter}
            onClear={() => setActiveFilters({})}
            context={astralCoreById as Record<string, AstralCore>}
          />

          <button
            type="button"
            className="studio-add-btn"
            onClick={handleNew}
          >
            + Nuevo perk
          </button>

          <ItemList
            items={visibleItems}
            loading={loading}
            error={error}
            getId={(p) => p.id}
            selectedId={
              editing.kind === "new"
                ? newDraft
                  ? (newDraft.payload as PerkDraftPayload).perkId
                  : null
                : editing.kind === "perk"
                ? editing.perkId
                : null
            }
            onSelect={handleSelect}
            ItemCard={PerkItemCard}
            emptyMessage="No tienes perks creados todavía."
            groupBy={() => null}
          />
        </section>

        <section className="catalog-browser-right">
          {editorProps === null ? (
            <div className="detail-panel is-empty">
              <p>Selecciona un perk o crea uno nuevo.</p>
            </div>
          ) : (
            <PerkEditor
              key={editorProps.key}
              initialData={editorProps.initialData}
              draftPayload={editorProps.draftPayload}
              originId={editorProps.originId}
              onSaved={async () => {
                setEditing({ kind: "none" })
                await refreshAfterSave()
                setReloadKey((k) => k + 1)
                useToastStore.getState().push("¡Perk guardado!", "success")
              }}
              onDeleted={async () => {
                setEditing({ kind: "none" })
                await refreshAfterSave()
                setReloadKey((k) => k + 1)
                useToastStore.getState().push("Perk eliminado.", "info")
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

function draftToPerk(
  payload: PerkDraftPayload,
  originId: string | null
): Perk {
  return {
    id: payload.perkId,
    created_by: originId ?? "draft",
    name: payload.name,
    description: payload.description,
    contentType: "perk",
    tier: payload.tier,
    perk_type: payload.perkType,
    icon: payload.icon,
    tags: payload.tags,
    astral_core_id: payload.astralCoreId,
    slots_bonus:
      payload.hasSlotBonus && payload.slotsBonus.trim() !== ""
        ? Number(payload.slotsBonus)
        : undefined,
    status: payload.isPublished ? "active" : "hidden",
    isDraft: true,
  }
}