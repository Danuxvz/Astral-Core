import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react"
import { supabase } from "../../../db/Supabase"
import { useSession } from "../../../db/useSession"
import { isAdminSession } from "../../../services/CreatorService"
import ContentListToolbar from "../../ui/ContentListToolbar"
import ItemList from "../../ui/ItemList"
import DetailPanel from "../../ui/DetailPanel"
import type { CatalogBrowserConfig, FilterValue } from "../../../types/Types"
import "../../styles/CatalogBrowser.scss"

type ActiveFilters = Record<string, FilterValue[]>

export interface CatalogBrowserPageProps<T, C = undefined> {
  config: CatalogBrowserConfig<T, C>
  context?: C
  toolbar?: ReactNode
}

/**
 * Catalog labels are presentation strings, so map them explicitly to their
 * Supabase tables instead of assuming the label is always a table name.
 */
function getContentTable(collection: string): string | null {
  const normalized = collection.trim().toLowerCase()

  const tables: Record<string, string> = {
    characters: "characters",
    npcs: "characters",
    módulos: "modules",
    modulos: "modules",
    modules: "modules",
    skills: "skills",
    perks: "perks",
    items: "items",
    jobs: "jobs",
    tags: "tags",
    "astral cores": "astral_cores",
    "astral cores ": "astral_cores",
    catalogs: "catalogs",
    constellations: "catalogs",
  }

  return tables[normalized] ?? null
}

export default function CatalogBrowserPage<T, C = undefined>({
  config,
  context,
  toolbar,
}: CatalogBrowserPageProps<T, C>) {
  const { session } = useSession()
  const isAdmin = isAdminSession(session)

  const [adminViewMode, setAdminViewMode] = useState(false)
  const [systemOnly, setSystemOnly] = useState(false)
  const [search, setSearch] = useState("")
  const [activeFilters, setActiveFilters] = useState<ActiveFilters>({})
  const [items, setItems] = useState<T[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [sortModeKey, setSortModeKey] = useState<string>(
    config.sortModes?.[0]?.key ?? ""
  )
  const [adoptingId, setAdoptingId] = useState<string | null>(null)

  // Never allow a non-admin session to retain or activate admin view mode.
  useEffect(() => {
    if (!isAdmin) setAdminViewMode(false)
  }, [isAdmin])

  const activeSortMode = useMemo(() => {
    if (!config.sortModes?.length) return null
    return config.sortModes.find((mode) => mode.key === sortModeKey)
      ?? config.sortModes[0]
  }, [config.sortModes, sortModeKey])

  const sortFn = activeSortMode?.sort ?? config.sort
  const activeGroupBy =
    activeSortMode?.groupBy !== undefined
      ? activeSortMode.groupBy
      : config.groupBy
  const formatGroupLabel =
    activeSortMode?.formatGroupLabel ?? config.formatGroupLabel

  useEffect(() => {
    let cancelled = false

    setLoading(true)
    setError(null)
    setSelectedId(null)

    config.load()
      .then((data) => {
        if (!cancelled) setItems(data)
      })
      .catch((err) => {
        if (cancelled) return
        console.error(`Failed to load ${config.collection}`, err)
        setError("No se pudo cargar el contenido.")
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [config])

  // Keep catalogs in sync with their Zustand source.
  useEffect(() => {
    if (!config.subscribeItems || !config.getItemsSnapshot) return

    const syncItems = () => setItems(config.getItemsSnapshot!())
    const unsubscribe = config.subscribeItems(syncItems)

    syncItems()
    return unsubscribe
  }, [config])

  const visibleItems = useMemo(() => {
    const query = search.trim().toLowerCase()

    const filtered = items.filter((item) => {
      const content = item as any

      if (systemOnly && content.created_by !== "system") {
        return false
      }

      if (query) {
        const creatorTag =
          typeof content.creator_tag === "string"
            ? content.creator_tag.toLowerCase()
            : ""

        if (
          !config.searchMatch(item, query) &&
          !creatorTag.includes(query)
        ) {
          return false
        }
      }

      for (const filter of config.filters) {
        const values = activeFilters[filter.key]
        if (
          values &&
          values.length > 0 &&
          !filter.match(item, values, context as C)
        ) {
          return false
        }
      }

      return true
    })

    if (!sortFn) return filtered

    const sorted = [...filtered]
    sorted.sort((a, b) => sortFn(a, b, context as C))
    return sorted
  }, [
    items,
    search,
    systemOnly,
    activeFilters,
    config,
    context,
    sortFn,
  ])

  const groupByFn = useMemo(
    () =>
      activeGroupBy
        ? (item: T) => activeGroupBy(item, context as C)
        : undefined,
    [activeGroupBy, context]
  )

  const selected = useMemo(
    () =>
      visibleItems.find((item) => config.getId(item) === selectedId) ?? null,
    [visibleItems, selectedId, config]
  )

  const handleToggleFilter = useCallback(
    (key: string, value: FilterValue) => {
      setActiveFilters((previous) => {
        const current = previous[key] ?? []

        return {
          ...previous,
          [key]: current.includes(value)
            ? current.filter((entry) => entry !== value)
            : [...current, value],
        }
      })
    },
    []
  )

  const handleClearFilters = useCallback(() => {
    setActiveFilters({})
    setSystemOnly(false)
  }, [])

  const handleSelect = useCallback(
    (item: T) => {
      const id = config.getId(item)
      setSelectedId((current) => current === id ? null : id)
    },
    [config]
  )

  const handleAdoptIntoSystem = useCallback(async (item: T) => {
    if (!isAdmin || !adminViewMode) {
      throw new Error("Administrator access is required.")
    }

    const table = getContentTable(config.collection)
    if (!table) {
      throw new Error(
        `No se pudo identificar la tabla de ${config.collection}.`
      )
    }

    const id = config.getId(item)
    setAdoptingId(id)

    try {
      const { data, error: updateError } = await supabase
        .from(table)
        .update({
          created_by: "system",
          creator_tag: "Sistema",
        })
        .eq("id", id)
        .select("id, created_by, creator_tag")
        .single()

      if (updateError) throw updateError
      if (!data) throw new Error("The content could not be updated.")

      setItems((current) =>
        current.map((entry) => {
          if (config.getId(entry) !== id) return entry

          return {
            ...entry,
            created_by: data.created_by,
            creator_tag: data.creator_tag,
          } as T
        })
      )
    } finally {
      setAdoptingId(null)
    }
  }, [adminViewMode, config, isAdmin])

  return (
    <main className="catalog-browser">
      <header className="catalog-browser-header">
        <h1>{config.title}</h1>
        {config.subtitle && <p>{config.subtitle}</p>}

        {isAdmin && (
          <label className="catalog-admin-view-toggle">
            <input
              type="checkbox"
              checked={adminViewMode}
              onChange={(event) => setAdminViewMode(event.target.checked)}
            />
            <span>Admin View Mode</span>
          </label>
        )}
      </header>

      <div className="catalog-browser-layout">
        <section className="catalog-browser-left">
          {toolbar}

          <ContentListToolbar
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder={`Buscar ${config.collection}…`}
            filters={config.filters}
            items={items}
            activeFilters={activeFilters}
            onToggleFilter={handleToggleFilter}
            onClearFilters={handleClearFilters}
            context={context as C}
            sortModes={config.sortModes}
            sortModeKey={sortModeKey}
            onSortModeChange={setSortModeKey}
          />

          <label className="catalog-system-only-filter">
            <input
              type="checkbox"
              checked={systemOnly}
              onChange={(event) => setSystemOnly(event.target.checked)}
            />
            <span>System only</span>
          </label>

          <ItemList
            items={visibleItems}
            loading={loading}
            error={error}
            getId={config.getId}
            selectedId={selectedId}
            onSelect={handleSelect}
            ItemCard={config.ItemCard}
            emptyMessage={`No hay ${config.collection} que coincidan con la búsqueda.`}
            groupBy={groupByFn}
            formatGroupLabel={formatGroupLabel}
          />
        </section>

        <section className="catalog-browser-right">
          <DetailPanel
            item={selected}
            DetailView={config.DetailView}
            empty={config.EmptyDetail}
            adminViewMode={isAdmin && adminViewMode}
            adopting={selected ? adoptingId === config.getId(selected) : false}
            onAdoptIntoSystem={
              selected
                ? () => handleAdoptIntoSystem(selected)
                : undefined
            }
          />
        </section>
      </div>
    </main>
  )
}