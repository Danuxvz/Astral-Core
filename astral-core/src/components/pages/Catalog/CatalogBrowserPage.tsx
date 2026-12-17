import { useCallback, useEffect, useMemo, useState } from "react"
import SearchBar from "../../ui/SearchBar"
import FilterPanel from "../../ui/FilterPanel"
import ItemList from "../../ui/ItemList"
import DetailPanel from "../../ui/DetailPanel"
import SortToggle from "../../ui/SortToggle"
import type { CatalogBrowserConfig, FilterValue } from "../../../types/Types"
import "../../styles/CatalogBrowser.scss"

type ActiveFilters = Record<string, FilterValue[]>

export interface CatalogBrowserPageProps<T, C = undefined> {
  config: CatalogBrowserConfig<T, C>
  context?: C
}

export default function CatalogBrowserPage<T, C = undefined>({
  config,
  context,
}: CatalogBrowserPageProps<T, C>) {
  const [search, setSearch] = useState("")
  const [activeFilters, setActiveFilters] = useState<ActiveFilters>({})
  const [items, setItems] = useState<T[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  // Sort mode — defaults to the first mode if the config offers any
  const [sortModeKey, setSortModeKey] = useState<string>(
    config.sortModes?.[0]?.key ?? ""
  )

  const activeSortMode = useMemo(() => {
    if (!config.sortModes?.length) return null
    return (
      config.sortModes.find((m) => m.key === sortModeKey) ??
      config.sortModes[0]
    )
  }, [config.sortModes, sortModeKey])

  const sortFn = activeSortMode?.sort ?? config.sort
  const activeGroupBy =
    activeSortMode?.groupBy !== undefined
      ? activeSortMode.groupBy
      : config.groupBy
  const formatGroupLabel =
    activeSortMode?.formatGroupLabel ?? config.formatGroupLabel

  // Load on collection change
  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    setSelectedId(null)

    config
      .load()
      .then((data) => {
        if (cancelled) return
        setItems(data)
        setLoading(false)
      })
      .catch((err) => {
        if (cancelled) return
        console.error(`Failed to load ${config.collection}`, err)
        setError("Failed to load content.")
        setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [config])

  // Filter → sort
  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase()

    const filtered = items.filter((item) => {
      if (q && !config.searchMatch(item, q)) return false

      for (const filter of config.filters) {
        const values = activeFilters[filter.key]
        if (values && values.length > 0) {
          if (!filter.match(item, values, context as C)) return false
        }
      }

      return true
    })

    if (!sortFn) return filtered

    const sorted = [...filtered]
    sorted.sort((a, b) => sortFn(a, b, context as C))
    return sorted
  }, [items, search, activeFilters, config, context, sortFn])

  // Memoize the groupBy wrapper so ItemList's memoization stays effective
  const groupByFn = useMemo(
    () =>
      activeGroupBy
        ? (item: T) => activeGroupBy(item, context as C)
        : undefined,
    [activeGroupBy, context]
  )

  const selected = useMemo(
    () => visibleItems.find((i) => config.getId(i) === selectedId) ?? null,
    [visibleItems, selectedId, config]
  )

  const handleToggleFilter = useCallback(
    (key: string, value: FilterValue) => {
      setActiveFilters((prev) => {
        const current = prev[key] ?? []
        const exists = current.includes(value)
        const next = exists
          ? current.filter((v) => v !== value)
          : [...current, value]
        return { ...prev, [key]: next }
      })
    },
    []
  )

  const handleClearFilters = useCallback(() => setActiveFilters({}), [])

  const handleSelect = useCallback(
    (item: T) => {
      const id = config.getId(item)
      setSelectedId((current) => (current === id ? null : id))
    },
    [config]
  )

  const showSortToggle =
    !!config.sortModes && config.sortModes.length > 1

  return (
    <main className="catalog-browser">
      <header className="catalog-browser-header">
        <h1>{config.title}</h1>
        {config.subtitle && <p>{config.subtitle}</p>}
      </header>

      <div className="catalog-browser-layout">
        <section className="catalog-browser-left">
          <SearchBar
            value={search}
            onChange={setSearch}
            placeholder={`Search ${config.collection}…`}
            trailing={
              showSortToggle ? (
                <SortToggle
                  modes={config.sortModes!}
                  currentKey={sortModeKey}
                  onChange={setSortModeKey}
                />
              ) : undefined
            }
          />

          <FilterPanel
            filters={config.filters}
            items={items}
            active={activeFilters}
            onToggle={handleToggleFilter}
            onClear={handleClearFilters}
            context={context as C}
          />

          <ItemList
            items={visibleItems}
            loading={loading}
            error={error}
            getId={config.getId}
            selectedId={selectedId}
            onSelect={handleSelect}
            ItemCard={config.ItemCard}
            emptyMessage={`No ${config.collection} match your search.`}
            groupBy={groupByFn}
            formatGroupLabel={formatGroupLabel}
          />
        </section>

        <section className="catalog-browser-right">
          <DetailPanel
            item={selected}
            DetailView={config.DetailView}
            empty={config.EmptyDetail}
          />
        </section>
      </div>
    </main>
  )
}