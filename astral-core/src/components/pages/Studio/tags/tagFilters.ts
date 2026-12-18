import type { FilterDef, FilterOption } from "../../../../types/Types"
import type { Tag } from "../../../../types/Types"

const NONE_SLUG = "__none__"

function categoryOptions(items: Tag[]): FilterOption[] {
  const seen = new Set<string>()
  let hasNone = false

  for (const tag of items) {
    if (!tag.category) {
      hasNone = true
      continue
    }
    seen.add(tag.category)
  }

  const options: FilterOption[] = [...seen]
    .sort()
    .map((cat) => ({ value: cat, label: capitalize(cat) }))

  if (hasNone) {
    options.push({ value: NONE_SLUG, label: "Sin categoría" })
  }
  return options
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export function buildTagFilters(): FilterDef<Tag>[] {
  return [
    {
      key: "category",
      label: "Categoría",
      options: categoryOptions,
      match: (tag, values) => {
        if (!tag.category) return values.includes(NONE_SLUG)
        return values.includes(tag.category)
      },
    },
  ]
}