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
    (count, arr) => count + (arr?.length ?? 0),
    0
  )

  const rendered = filters
    .map((filter) => ({
      filter,
      options: filter.options(items, context),
    }))
    .filter(({ filter, options }) =>
      options.length > 1 ||
      (filter.showSingleOption === true && options.length === 1)
    )

  if (rendered.length === 0) return null

  return (
    <div className="filter-panel">
      <button
        type="button"
        className={`filter-panel-toggle${open ? " is-open" : ""}`}
        onClick={() => setOpen((current) => !current)}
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

            const hasActiveInGroup = options.some((option) =>
              active[filter.key]?.includes(option.value)
            )

            const OptionRenderer = filter.renderOption

            return (
              <div key={filter.key} className="filter-panel-group">
                <div className="filter-panel-label">{filter.label}</div>

                <div
                  className={`${containerClass}${hasActiveInGroup ? " has-active" : ""}`}
                >
                  {options.map((option) => {
                    const isActive = !!active[filter.key]?.includes(
                      option.value
                    )

                    const content = OptionRenderer ? (
                      <OptionRenderer
                        option={option}
                        isActive={isActive}
                      />
                    ) : (
                      option.label
                    )

                    return (
                      <button
                        key={String(option.value)}
                        type="button"
                        className={
                          "filter-chip" +
                          (isTagsLayout ? " filter-chip--tag" : "") +
                          (isActive ? " is-active" : "")
                        }
                        onClick={() =>
                          onToggle(filter.key, option.value)
                        }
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