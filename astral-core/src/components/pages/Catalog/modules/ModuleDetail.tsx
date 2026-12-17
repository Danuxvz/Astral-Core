import { useEffect, useMemo, type ReactNode } from "react"
import type { Module, Tag as TagModel } from "../../../../types/Types"
import ModuleIcon from "../../../ui/ModuleIcon"
import Tag from "../../../ui/Tag"
import RichText from "../../../ui/RichText"
import TierDots from "../../../ui/TierDots"
import {
  useCatalogStore,
  useCatalogsForModule,
} from "../../../../db/store/CatalogStore"
import { useTagStore } from "../../../../db/store/TagStore"
import "../../../styles/DetailPanel.scss"

interface ModuleDetailProps {
  item: Module
}

interface DerivedTag {
  slug: string
  value?: ReactNode
  category?: string
}

function inferModuleTagCategory(
  module: Module,
  slug: string
): string | undefined {
  if (module.module_type === "range" && module.range_type === slug) {
    return "range"
  }
  if (module.module_type === "effect" && module.element === slug) {
    return "effect"
  }
  if (module.module_type === "special") {
    if (slug === "special_category") return "special"
    if (module.timing === slug) return "special"
  }
  return undefined
}

function deriveSubheaderTags(
  module: Module,
  tagsBySlug: Record<string, TagModel>
): DerivedTag[] {
  const out: DerivedTag[] = []

  if (module.module_type === "range") {
    if (module.range_type) {
      const known = tagsBySlug[module.range_type]
      if (known && known.category === "range") {
        out.push({ slug: module.range_type, value: module.range_value })
      } else {
        out.push({
          slug: module.range_type,
          value: module.range_value,
          category: "range",
        })
      }
    }
  } else if (module.module_type === "effect") {
    if (module.element) {
      out.push({ slug: module.element })
    }
    if (module.duration) {
      out.push({ slug: module.duration })
    }
  } else if (module.module_type === "special") {
    out.push({ slug: "special_category" })
    if (module.timing) {
      out.push({ slug: module.timing })
    }
  }

  const skip = new Set<string | undefined>([
    `${module.module_type}_category`,
    module.range_type,
    module.timing,
    module.element,
    module.duration,
    "duration",
  ])

  for (const slug of module.tags ?? []) {
    if (skip.has(slug)) continue
    const cat = tagsBySlug[slug]?.category
    if (slug === "cost" || cat === "restriction" || cat === "requirement") {
      out.push({ slug })
    }
  }

  return out
}

export default function ModuleDetail({ item }: ModuleDetailProps) {
  const catalogLoaded = useCatalogStore((s) => s.loaded)
  const loadCatalogs = useCatalogStore((s) => s.loadCatalogs)
  const catalogs = useCatalogsForModule(item.id)

  const tagLoaded = useTagStore((s) => s.loaded)
  const loadTags = useTagStore((s) => s.loadTags)
  const tagsBySlug = useTagStore((s) => s.tagsBySlug)

  useEffect(() => {
    if (!catalogLoaded) loadCatalogs()
  }, [catalogLoaded, loadCatalogs])

  useEffect(() => {
    if (!tagLoaded) loadTags()
  }, [tagLoaded, loadTags])

  const subheaderTags = useMemo(
    () => deriveSubheaderTags(item, tagsBySlug),
    [item, tagsBySlug]
  )

  const tintColor =
    item.icon_tint && catalogs[0]?.color ? catalogs[0].color : undefined

  return (
    <article className="module-detail">
      <header className="module-detail-header">
        <div className="module-detail-icon">
          <ModuleIcon
            icon={item.icon}
            alt={item.name}
            size={64}
            tintColor={tintColor}
          />
        </div>

        <h2 className="module-detail-name">{item.name}</h2>

        <TierDots tier={item.tier} size={8} />

        {catalogs.length > 0 && (
          <span className="module-detail-constellation">
            {catalogs.map((c) => c.name).join(" · ")}
          </span>
        )}
      </header>

      {subheaderTags.length > 0 && (
        <div className="module-detail-subheader-tags">
          {subheaderTags.map((t, i) => (
            <Tag
              key={`${t.slug}-${i}`}
              slug={t.slug}
              value={t.value}
              category={t.category}
            />
          ))}
        </div>
      )}

      <div className="module-detail-description">
        <RichText text={item.description} />
      </div>

      {item.tags && item.tags.length > 0 && (
        <div className="module-detail-tag-list">
          {item.tags.map((slug) => (
            <Tag
              key={slug}
              slug={slug}
              category={inferModuleTagCategory(item, slug)}
            />
          ))}
        </div>
      )}
    </article>
  )
}