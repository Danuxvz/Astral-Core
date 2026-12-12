import { useMemo, useRef, type ComponentType } from "react"
import { useVirtualizer } from "@tanstack/react-virtual"
import type { ItemCardProps } from "../../types/Types"
import "../styles/ItemList.scss"

type Row<T> =
  | { type: "header"; key: string; label: string }
  | { type: "item"; key: string; item: T; id: string }

export interface ItemListProps<T> {
  items: T[]
  loading?: boolean
  error?: string | null
  getId: (item: T) => string
  selectedId: string | null
  onSelect: (item: T) => void
  ItemCard: ComponentType<ItemCardProps<T>>
  emptyMessage?: string
  loadingMessage?: string
  className?: string

  /**
   * Optional grouping. Items are rendered in array order — the caller is
   * responsible for sorting so that items with the same group key are
   * adjacent. A group header is inserted whenever the key changes.
   */
  groupBy?: (item: T) => string | null
  formatGroupLabel?: (key: string) => string

  /** Estimated row height in px for the virtualizer. Defaults to 72. */
  estimateRowHeight?: number
}

export default function ItemList<T>({
  items,
  loading = false,
  error = null,
  getId,
  selectedId,
  onSelect,
  ItemCard,
  emptyMessage = "No items found.",
  loadingMessage = "Loading…",
  className = "",
  groupBy,
  formatGroupLabel,
  estimateRowHeight = 72,
}: ItemListProps<T>) {
  // ── Flatten items into rows (optional group headers interleaved) ──
  const rows = useMemo<Row<T>[]>(() => {
    if (!groupBy) {
      return items.map((item) => {
        const id = getId(item)
        return { type: "item", key: id, item, id } as const
      })
    }

    const out: Row<T>[] = []
    let lastGroup: string | null | undefined = undefined

    for (const item of items) {
      const group = groupBy(item)
      if (group !== lastGroup) {
        if (group) {
          out.push({
            type: "header",
            key: `h:${group}`,
            label: formatGroupLabel ? formatGroupLabel(group) : group,
          })
        }
        lastGroup = group
      }
      const id = getId(item)
      out.push({ type: "item", key: id, item, id })
    }
    return out
  }, [items, groupBy, formatGroupLabel, getId])

  // ── Virtualizer ──
  const scrollRef = useRef<HTMLDivElement>(null)
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => estimateRowHeight,
    overscan: 6,
  })

  // ── Non-render states ──
  if (loading) {
    return (
      <div className={`item-list-state ${className}`.trim()}>
        {loadingMessage}
      </div>
    )
  }
  if (error) {
    return (
      <div className={`item-list-state is-error ${className}`.trim()}>
        {error}
      </div>
    )
  }
  if (rows.length === 0) {
    return (
      <div className={`item-list-state ${className}`.trim()}>
        {emptyMessage}
      </div>
    )
  }

  return (
    <div ref={scrollRef} className={`item-list ${className}`.trim()}>
      <div
        className="item-list-inner"
        style={{ height: virtualizer.getTotalSize() }}
      >
        {virtualizer.getVirtualItems().map((vItem) => {
          const row = rows[vItem.index]
          const isHeader = row.type === "header"

          return (
            <div
              key={row.key}
              ref={virtualizer.measureElement}
              data-index={vItem.index}
              className={
                "item-list-row" + (isHeader ? " item-list-row--header" : "")
              }
              style={{ transform: `translateY(${vItem.start}px)` }}
            >
              {isHeader ? (
                <div className="item-list-group-label">{row.label}</div>
              ) : (
                <ItemCard
                  item={row.item}
                  selected={row.id === selectedId}
                  onClick={() => onSelect(row.item)}
                />
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}