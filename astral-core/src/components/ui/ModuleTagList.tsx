import type { Module } from "../../types/Types"
import Tag from "./Tag"
import { extractRichTextTagSlugs } from "../../services/richTextTags"

interface ModuleTagListProps {
  module: Module
  className?: string
}

/**
 * Shared module-tag renderer. It keeps every stored tag and adds metadata
 * fields that are maintained outside the `tags` array (notably duration).
 * Built-in metadata gets its proper visual category; custom tags still use
 * the category stored in the tags table.
 */
export default function ModuleTagList({ module, className = "" }: ModuleTagListProps) {
  const slugs = [...(module.tags ?? []), ...(module.cost_tag ? [module.cost_tag] : []), ...extractRichTextTagSlugs(module.description)]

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
  if (uniqueSlugs.length === 0) return null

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
      {uniqueSlugs.map((slug) => (
        <Tag key={slug} slug={slug} category={categoryFor(slug)} />
      ))}
    </div>
  )
}
