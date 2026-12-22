import type { Module } from "../../types/Types"
import Tag from "./Tag"
import { extractRichTextTagSlugs } from "../../services/richTextTags"

interface ModuleTagListProps {
  module: Module
  className?: string
}

/** Shared module-tag renderer, including requirement/cost tags. */
export default function ModuleTagList({ module, className = "" }: ModuleTagListProps) {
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
  // Older records may have a custom requirement slug in cost_tag. Keep it
  // visible as a requirement until that record is edited and saved again.
  const requirementSlug = isTypedCost
    ? (costValue ? module.cost_tag! : "")
    : costValue || module.cost_tag || ""
  const requirementValue = isTypedCost ? costValue || undefined : undefined

  if (uniqueSlugs.length === 0 && !requirementSlug) return null

  const categoryFor = (slug: string): string | undefined => {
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

  return (
    <div className={className}>
      {requirementSlug && (
        <Tag
          key="module-requirement"
          slug={requirementSlug}
          value={requirementValue}
          category="requirement"
        />
      )}
      {uniqueSlugs.map((slug) => (
        <Tag key={slug} slug={slug} category={categoryFor(slug)} />
      ))}
    </div>
  )
}
