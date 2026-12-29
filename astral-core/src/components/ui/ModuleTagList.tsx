import { useEffect } from "react"
import type { Module } from "../../types/Types"
import { useTagStore } from "../../db/store/TagStore"
import Tag from "./Tag"
import { extractRichTextTagSlugs } from "../../services/richTextTags"
import {
  isRangeDefenseTag,
  isStatRequirementTag,
  RANGE_DEFENSE_LABELS,
} from "../../services/moduleTagRules"

export interface ModuleTagEntry {
  slug: string
  value?: string
  category?: string
  label?: string
}

interface ModuleTagListProps {
  module: Module
  className?: string
  /** Tags already presented elsewhere in the surrounding detail view. */
  excludeSlugs?: string[]
}

/** Build the complete set of visible metadata tags for a module. */
export function getModuleTagEntries(module: Module): ModuleTagEntry[] {
  const ignoredCostSlugs = new Set(
    [module.cost_tag, "ep_cost", "hp_cost"]
      .filter((slug): slug is string => Boolean(slug))
      .map((slug) => slug.trim().toLowerCase())
  )

  const slugs = [
    ...(module.tags ?? []).filter(
      (slug) => !ignoredCostSlugs.has(slug.trim().toLowerCase()) && slug.trim().toLowerCase() !== "special_category"
    ),
    ...extractRichTextTagSlugs(module.description),
  ]

  if (module.module_type === "effect") {
    if (module.element) slugs.push(module.element)
    if (module.duration) slugs.push(module.duration)
  } else if (module.module_type === "range") {
    if (module.range_type) slugs.push(module.range_type)
  } else if (module.module_type === "special") {
    if (module.timing) slugs.push(module.timing)
  }

  // Compare normalized slugs so case or stray whitespace cannot create
  // duplicate pills when the same tag comes from multiple module fields.
  const uniqueSlugs = Array.from(
    new Map(
      slugs
        .map((slug) => slug.trim())
        .filter(Boolean)
        .map((slug) => [slug.toLowerCase(), slug] as const)
    ).values()
  )

  const costValue = module.cost_value?.trim() ?? ""
  const isTypedCost = module.cost_tag === "ep_cost" || module.cost_tag === "hp_cost"
  const isOtherCost = module.cost_tag === "other" || module.cost_tag === "misc"
  const requirementSlug = isTypedCost
    ? (costValue ? module.cost_tag! : "")
    : costValue || (!isOtherCost ? module.cost_tag || "" : "")
  const requirementValue = isTypedCost ? costValue || undefined : undefined

  const entries: ModuleTagEntry[] = []
  if (requirementSlug) {
    entries.push({
      slug: requirementSlug,
      value: requirementValue,
      category: "requirement",
    })
  }

  const categoryFor = (slug: string): string | undefined => {
    if (isStatRequirementTag(slug)) return "restriction"
    if (module.module_type === "range" && isRangeDefenseTag(slug)) return "restriction"
    if (module.module_type === "range" && module.range_type === slug) return "range"
    if (module.module_type === "effect") {
      if (module.element === slug) return "effect"
      if (module.duration === slug) return "duration"
    }
    if (module.module_type === "special") {
      if (module.timing === slug) return "special"
    }
    return undefined
  }

  for (const slug of uniqueSlugs) {
    const label =
      module.module_type === "range" && isRangeDefenseTag(slug)
        ? RANGE_DEFENSE_LABELS[slug]
        : undefined
    entries.push({ slug, category: categoryFor(slug), label })
  }

  return entries
}

/** Shared module-tag renderer, including requirement/cost tags. */
export default function ModuleTagList({
  module,
  className = "",
  excludeSlugs = [],
}: ModuleTagListProps) {
  const tagsLoaded = useTagStore((state) => state.loaded)
  const loadTags = useTagStore((state) => state.loadTags)
  const tagsBySlug = useTagStore((state) => state.tagsBySlug)

  useEffect(() => {
    if (!tagsLoaded) void loadTags()
  }, [tagsLoaded, loadTags])

  const excludedSlugs = new Set(excludeSlugs.map((slug) => slug.trim().toLowerCase()))
  const excludedLabels = new Set(
    excludeSlugs.map((slug) => {
      const normalizedSlug = slug.trim().toLowerCase()
      return (tagsBySlug[normalizedSlug]?.name ?? normalizedSlug).trim().toLowerCase()
    })
  )
  const seenLabels = new Set<string>()
  const entries = getModuleTagEntries(module).filter((entry) => {
    const normalizedSlug = entry.slug.trim().toLowerCase()
    const label = (entry.label ?? tagsBySlug[normalizedSlug]?.name ?? normalizedSlug)
      .trim()
      .toLowerCase()
    const value = entry.value?.trim().toLowerCase() ?? ""
    const identity = `${label}\u0000${value}`

    if (excludedSlugs.has(normalizedSlug) || excludedLabels.has(label)) return false
    if (seenLabels.has(identity)) return false
    seenLabels.add(identity)
    return true
  })
  if (entries.length === 0) return null

  return (
    <div className={className}>
      {entries.map((entry, index) => (
        <Tag
          key={`${entry.slug}-${entry.value ?? ""}-${index}`}
          slug={entry.slug}
          value={entry.value}
          category={entry.category}
        >
          {entry.label}
        </Tag>
      ))}
    </div>
  )
}
