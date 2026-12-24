import type { Module } from "../../types/Types"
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
}

/** Build the complete set of visible metadata tags for a module. */
export function getModuleTagEntries(module: Module): ModuleTagEntry[] {
  const slugs = [
    ...(module.tags ?? []).filter(
      (slug) => slug !== module.cost_tag && slug !== "ep_cost" && slug !== "hp_cost"
    ),
    ...extractRichTextTagSlugs(module.description),
  ]

  if (module.module_type === "effect") {
    if (module.element) slugs.push(module.element)
    if (module.duration) slugs.push(module.duration)
  } else if (module.module_type === "range") {
    if (module.range_type) slugs.push(module.range_type)
  } else if (module.module_type === "special") {
    slugs.push("special_category")
    if (module.timing) slugs.push(module.timing)
  }

  const uniqueSlugs = Array.from(new Set(slugs.filter((slug) => slug.length > 0)))
  const costValue = module.cost_value?.trim() ?? ""
  const isTypedCost = module.cost_tag === "ep_cost" || module.cost_tag === "hp_cost"
  const requirementSlug = isTypedCost
    ? (costValue ? module.cost_tag! : "")
    : costValue || module.cost_tag || ""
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
      if (slug === "special_category" || module.timing === slug) return "special"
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
export default function ModuleTagList({ module, className = "" }: ModuleTagListProps) {
  const entries = getModuleTagEntries(module)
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
