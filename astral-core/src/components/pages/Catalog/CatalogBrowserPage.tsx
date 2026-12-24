import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react"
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

export default function CatalogBrowserPage<T, C = undefined>({
  config,
  context,
  toolbar,
}: CatalogBrowserPageProps<T, C>) {
  const [search, setSearch] = useState("")
  const [activeFilters, setActiveFilters] = useState<ActiveFilters>({})
  const [items, setItems] = useState<T[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [sortModeKey, setSortModeKey] = useState<string>(config.sortModes?.[0]?.key ?? "")

  const activeSortMode = useMemo(() => {
    if (!config.sortModes?.length) return null
    return config.sortModes.find((mode) => mode.key === sortModeKey) ?? config.sortModes[0]
  }, [config.sortModes, sortModeKey])

  const sortFn = activeSortMode?.sort ?? config.sort
  const activeGroupBy = activeSortMode?.groupBy !== undefined ? activeSortMode.groupBy : config.groupBy
  const formatGroupLabel = activeSortMode?.formatGroupLabel ?? config.formatGroupLabel

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    setSelectedId(null)
    config.load()
      .then((data) => {
        if (cancelled) return
        setItems(data)
        setLoading(false)
      })
      .catch((err) => {
        if (cancelled) return
        console.error(`Failed to load ${config.collection}`, err)
        setError("No se pudo cargar el contenido.")
        setLoading(false)
      })
    return () => { cancelled = true }
  }, [config])

  // Keep catalog lists in sync with their Zustand source instead of leaving a
  // one-time local copy mounted after the store has been refreshed.
  useEffect(() => {
    if (!config.subscribeItems || !config.getItemsSnapshot) return
    const syncItems = () => setItems(config.getItemsSnapshot!())
    const unsubscribe = config.subscribeItems(syncItems)
    syncItems()
    return unsubscribe
  }, [config])

  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase()
    const filtered = items.filter((item) => {
      if (q && !config.searchMatch(item, q)) return false
      for (const filter of config.filters) {
        const values = activeFilters[filter.key]
        if (values && values.length > 0 && !filter.match(item, values, context as C)) return false
      }
      return true
    })
    if (!sortFn) return filtered
    const sorted = [...filtered]
    sorted.sort((a, b) => sortFn(a, b, context as C))
    return sorted
  }, [items, search, activeFilters, config, context, sortFn])

  const groupByFn = useMemo(
    () => activeGroupBy ? (item: T) => activeGroupBy(item, context as C) : undefined,
    [activeGroupBy, context]
  )

  const selected = useMemo(
    () => visibleItems.find((item) => config.getId(item) === selectedId) ?? null,
    [visibleItems, selectedId, config]
  )

  const handleToggleFilter = useCallback((key: string, value: FilterValue) => {
    setActiveFilters((previous) => {
      const current = previous[key] ?? []
      return { ...previous, [key]: current.includes(value) ? current.filter((v) => v !== value) : [...current, value] }
    })
  }, [])

  const handleClearFilters = useCallback(() => setActiveFilters({}), [])
  const handleSelect = useCallback((item: T) => {
    const id = config.getId(item)
    setSelectedId((current) => current === id ? null : id)
  }, [config])

  return (
    <main className="catalog-browser">
      <header className="catalog-browser-header">
        <h1>{config.title}</h1>
        {config.subtitle && <p>{config.subtitle}</p>}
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
          <DetailPanel item={selected} DetailView={config.DetailView} empty={config.EmptyDetail} />
        </section>
      </div>
    </main>
  )
}
