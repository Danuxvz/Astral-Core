import { useEffect, useMemo, useState } from "react"
import type {
  DraftRecord,
  Item,
  ItemDraftPayload,
  ItemType,
} from "../../../../types/Types"
import SearchBar from "../../../ui/SearchBar"
import ItemList from "../../../ui/ItemList"
import { useSession } from "../../../../db/useSession"
import { useAdminModeStore } from "../../../../db/store/AdminModeStore"
import { useToastStore } from "../../../../db/store/ToastStore"
import { getCreatorIdentity } from "../../../../services/CreatorService"
import { fetchUserItems } from "../../../../services/ItemService"
import {
  listDraftsOfType,
  resolveDraftUserId,
  saveDraft,
  clearDraftForOrigin,
} from "../../../../services/DraftService"
import ItemItemCard from "../../Catalog/items/ItemItemCard"
import ItemEditor from "./ItemEditor"
import "../../../styles/CatalogBrowser.scss"
import "../../../styles/ItemsCatalog.scss"

type EditingTarget =
  | { kind: "none" }
  | { kind: "new" }
  | { kind: "item"; itemId: string }

const ITEM_TYPES: { value: ItemType; label: string }[] = [
  { value: "equipment", label: "Equipment" },
  { value: "consumable", label: "Consumable" },
  { value: "component", label: "Components" },
]

export default function ItemStudioPage() {
  const { session, loading: sessionLoading } = useSession()
  const adminMode = useAdminModeStore((s) => s.adminMode)
  const identity = useMemo(
    () => getCreatorIdentity(session, adminMode),
    [session, adminMode]
  )
  const userId = resolveDraftUserId(session)

  const [activeTab, setActiveTab] = useState<ItemType>("equipment")
  const [items, setItems] = useState<Item[]>([])
  const [drafts, setDrafts] = useState<DraftRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [editing, setEditing] = useState<EditingTarget>({ kind: "none" })
  const [search, setSearch] = useState("")

  useEffect(() => {
    if (!session) {
      setLoading(false)
      return
    }

    let cancelled = false
    setLoading(true)
    setError(null)
    Promise.all([
      fetchUserItems(identity.created_by),
      listDraftsOfType("item", userId),
    ])
      .then(([itemData, draftData]) => {
        if (cancelled) return
        setItems(itemData)
        setDrafts(draftData)
        setLoading(false)
      })
      .catch((err) => {
        console.error("Failed to load user items", err)
        if (cancelled) return
        setError("No se pudieron cargar tus items.")
        setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [identity.created_by, userId, reloadKey, session])

  const itemDrafts = useMemo(() => {
    const map = new Map<string, DraftRecord>()
    for (const draft of drafts) {
      if (draft.published_id) map.set(draft.published_id, draft)
    }
    return map
  }, [drafts])

  const newDraftOriginId = `new:${activeTab}`
  const newDraft = useMemo(
    () => drafts.find((draft) => draft.published_id === newDraftOriginId) ?? null,
    [drafts, newDraftOriginId]
  )

  const allListItems = useMemo(() => {
    const result: Item[] = []
    if (newDraft) {
      result.push(draftToItem(newDraft.payload as ItemDraftPayload, null))
    }

    for (const item of items) {
      if (item.item_type !== activeTab) continue
      const draft = itemDrafts.get(item.id)
      result.push(
        draft
          ? draftToItem(draft.payload as ItemDraftPayload, item.id)
          : item
      )
    }
    return result
  }, [activeTab, items, itemDrafts, newDraft])

  const visibleItems = useMemo(() => {
    const query = search.trim().toLowerCase()
    if (!query) return allListItems
    return allListItems.filter((item) => {
      const passiveText = (item.passive_effects_data ?? [])
        .map((effect) => `${effect.title} ${effect.description}`)
        .join(" ")
      const skillText = (item.skills ?? []).map((skill) => skill.name).join(" ")
      const moduleText = (item.modules ?? []).map((module) => module.name).join(" ")
      return [item.name, item.description, passiveText, skillText, moduleText]
        .some((value) => value.toLowerCase().includes(query))
    })
  }, [allListItems, search])

  const handleNew = () => setEditing({ kind: "new" })

  const handleSelect = (item: Item) => {
    if (item.isDraft && newDraft) {
      const payload = newDraft.payload as ItemDraftPayload
      if (payload.itemId === item.id) {
        setEditing({ kind: "new" })
        return
      }
    }
    setEditing({ kind: "item", itemId: item.id })
  }

  const handleDraftSave = async (
    payload: ItemDraftPayload,
    originId: string | null
  ) => {
    await saveDraft("item", userId, originId ?? `new:${payload.itemType}`, payload)
    setDrafts(await listDraftsOfType("item", userId))
  }

  const handleDraftClear = async (originId: string | null) => {
    await clearDraftForOrigin("item", userId, originId)
    setDrafts(await listDraftsOfType("item", userId))
  }

  const refreshAfterSave = async () => {
    try {
      const [itemData, draftData] = await Promise.all([
        fetchUserItems(identity.created_by),
        listDraftsOfType("item", userId),
      ])
      setItems(itemData)
      setDrafts(draftData)
    } catch (err) {
      console.error("Refresh after item save failed", err)
    }
  }

  const editorProps = (() => {
    if (editing.kind === "none") return null
    if (editing.kind === "new") {
      return {
        key: `new-${activeTab}`,
        originId: null,
        initialData: undefined,
        draftPayload: newDraft?.payload as ItemDraftPayload | undefined,
      }
    }

    const item = items.find((entry) => entry.id === editing.itemId)
    const draft = itemDrafts.get(editing.itemId)
    return {
      key: editing.itemId,
      originId: editing.itemId,
      initialData: item,
      draftPayload: draft?.payload as ItemDraftPayload | undefined,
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
          Inicia sesión para crear y editar tus items.
        </div>
      </main>
    )
  }

  return (
    <main className="catalog-browser item-studio">
      <header className="catalog-browser-header">
        <h1>Items Studio</h1>
        <p>Diseña equipos, consumibles y componentes.</p>
      </header>

      <div className="catalog-browser-layout">
        <section className="catalog-browser-left">
          <div className="item-category-tabs" role="tablist" aria-label="Categoría de item">
            {ITEM_TYPES.map((tab) => (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.value}
                className={activeTab === tab.value ? "is-active" : ""}
                onClick={() => {
                  setActiveTab(tab.value)
                  setEditing({ kind: "none" })
                  setSearch("")
                }}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <SearchBar
            value={search}
            onChange={setSearch}
            placeholder={`Buscar ${activeTab}…`}
          />

          <button type="button" className="studio-add-btn" onClick={handleNew}>
            + New {activeTab === "equipment" ? "equipment" : activeTab}
          </button>

          <ItemList
            items={visibleItems}
            loading={loading}
            error={error}
            getId={(item) => item.id}
            selectedId={
              editing.kind === "new"
                ? newDraft
                  ? (newDraft.payload as ItemDraftPayload).itemId
                  : null
                : editing.kind === "item"
                ? editing.itemId
                : null
            }
            onSelect={handleSelect}
            ItemCard={ItemItemCard}
            emptyMessage={`No ${activeTab} items yet.`}
            groupBy={() => null}
          />
        </section>

        <section className="catalog-browser-right">
          {editorProps === null ? (
            <div className="detail-panel is-empty">
              <p>Select an item or create a new one.</p>
            </div>
          ) : (
            <ItemEditor
              key={editorProps.key}
              initialData={editorProps.initialData}
              draftPayload={editorProps.draftPayload}
              defaultType={activeTab}
              originId={editorProps.originId}
              onSaved={async () => {
                setEditing({ kind: "none" })
                await refreshAfterSave()
                setReloadKey((key) => key + 1)
                useToastStore.getState().push("Item saved.", "success")
              }}
              onDeleted={async () => {
                setEditing({ kind: "none" })
                await refreshAfterSave()
                setReloadKey((key) => key + 1)
                useToastStore.getState().push("Item deleted.", "info")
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

function draftToItem(
  payload: ItemDraftPayload,
  originId: string | null
): Item {
  return {
    id: payload.itemId,
    created_by: originId ?? "draft",
    name: payload.name ?? "",
    description: payload.description ?? "",
    contentType: "item",
    item_type: payload.itemType ?? "equipment",
    icon: payload.icon ?? "",
    passive_effects_data: payload.passiveEffects ?? [],
    skill_ids: payload.skillIds ?? [],
    module_ids: payload.moduleIds ?? [],
    status: payload.isPublished ? "active" : "hidden",
    isDraft: true,
  }
}
