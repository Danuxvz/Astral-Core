import { useState } from "react"
import type { FilterDef, FilterValue } from "../../types/Types"
import "../styles/FilterPanel.scss"

export interface FilterPanelProps<T, C = undefined> {
  filters: FilterDef<T, C>[]
  items: T[]
  active: Record<string, FilterValue[]>
  onToggle: (key: string, value: FilterValue) => void
  onClear: () => void
  context: C

}

export default function FilterPanel<T, C = undefined>({
  filters,
  items,
  active,
  onToggle,
  onClear,
  context,
}: FilterPanelProps<T, C>) {
  const [open, setOpen] = useState(false)

  const hasActive = Object.values(active).some(
    (arr) => arr && arr.length > 0
  )
  const activeCount = Object.values(active).reduce(
    (n, arr) => n + (arr?.length ?? 0),
    0
  )

  const rendered = filters
    .map((filter) => ({
      filter,
      options: filter.options(items, context),
    }))
    .filter(({ options }) => options.length > 1)

  if (rendered.length === 0) return null

  return (
    <div className="filter-panel">
      <button
        type="button"
        className={`filter-panel-toggle${open ? " is-open" : ""}`}
        onClick={() => setOpen(() => !open)}
        aria-expanded={open}
      >
        Filtros
        {activeCount > 0 && (
          <span className="filter-panel-count">{activeCount}</span>
        )}
      </button>

      {open && (
        <div className="filter-panel-body">
          {rendered.map(({ filter, options }) => {
            const isTagsLayout = filter.layout === "tags"
            const containerClass = isTagsLayout
              ? "filter-panel-tags-scroll"
              : "filter-panel-chips"
            const hasActiveInGroup = options.some((opt) =>
              active[filter.key]?.includes(opt.value)
            )
            const OptionRenderer = filter.renderOption

            return (
              <div key={filter.key} className="filter-panel-group">
                <div className="filter-panel-label">{filter.label}</div>
                <div
                  className={`${containerClass}${hasActiveInGroup ? " has-active" : ""}`}
                >
                  {options.map((opt) => {
                    const isActive = !!active[filter.key]?.includes(opt.value)
                    const content = OptionRenderer ? (
                      <OptionRenderer option={opt} isActive={isActive} />
                    ) : (
                      opt.label
                    )

                    return (
                      <button
                        key={String(opt.value)}
                        type="button"
                        className={
                          "filter-chip" +
                          (isTagsLayout ? " filter-chip--tag" : "") +
                          (isActive ? " is-active" : "")
                        }
                        onClick={() => onToggle(filter.key, opt.value)}
                      >
                        {content}
                      </button>
                    )
                  })}
                </div>
              </div>
            )
          })}

          {hasActive && (
            <button
              type="button"
              className="filter-panel-clear"
              onClick={onClear}
            >
              Limpiar filtros
            </button>
          )}
        </div>
      )}
    </div>
  )
}