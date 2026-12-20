import { useEffect, useMemo, type ReactNode } from "react"
import type { Catalog, Module, Tag as TagModel } from "../../../../types/Types"
import CatalogModuleIcon from "../../../ui/CatalogModuleIcon"
import Tag from "../../../ui/Tag"
import ModuleTagList from "../../../ui/ModuleTagList"
import RichText from "../../../ui/RichText"
import TierDots from "../../../ui/TierDots"
import { useCatalogStore, useCatalogsForModule } from "../../../../db/store/CatalogStore"
import { useTagStore } from "../../../../db/store/TagStore"
import "../../../styles/DetailPanel.scss"

interface ModuleDetailProps {
  item: Module
  catalogContext?: Catalog | null
}

interface DerivedTag {
  slug: string
  value?: ReactNode
  category?: string
}


function deriveSubheaderTags(module: Module, tagsBySlug: Record<string, TagModel>): DerivedTag[] {
  const out: DerivedTag[] = []
  if (module.module_type === "range" && module.range_type) {
    const known = tagsBySlug[module.range_type]
    out.push(known?.category === "range"
      ? { slug: module.range_type, value: module.range_value }
      : { slug: module.range_type, value: module.range_value, category: "range" })
  } else if (module.module_type === "effect") {
    if (module.element) out.push({ slug: module.element })
    if (module.duration) out.push({ slug: module.duration, category: "duration" })
  } else if (module.module_type === "special") {
    out.push({ slug: "special_category", category: "special" })
    if (module.timing) out.push({ slug: module.timing, category: "special" })
  }

  const skip = new Set<string | undefined>([
    `${module.module_type}_category`, module.range_type, module.timing,
    module.element, module.duration, "duration",
  ])
  for (const slug of module.tags ?? []) {
    if (skip.has(slug)) continue
    const category = tagsBySlug[slug]?.category
    if (slug === "cost" || category === "restriction" || category === "requirement") {
      out.push({ slug })
    }
  }
  return out
}

export default function ModuleDetail({ item, catalogContext }: ModuleDetailProps) {
  const catalogLoaded = useCatalogStore((state) => state.loaded)
  const loadCatalogs = useCatalogStore((state) => state.loadCatalogs)
  const catalogs = useCatalogsForModule(item.id)
  const tagLoaded = useTagStore((state) => state.loaded)
  const loadTags = useTagStore((state) => state.loadTags)
  const tagsBySlug = useTagStore((state) => state.tagsBySlug)

  useEffect(() => {
    if (!catalogLoaded) void loadCatalogs()
  }, [catalogLoaded, loadCatalogs])
  useEffect(() => {
    if (!tagLoaded) void loadTags()
  }, [tagLoaded, loadTags])

  const subheaderTags = useMemo(
    () => deriveSubheaderTags(item, tagsBySlug),
    [item, tagsBySlug]
  )

  return (
    <article className="module-detail">
      <header className="module-detail-header">
        <div className="module-detail-icon">
          <CatalogModuleIcon module={item} alt={item.name} size={64} catalogContext={catalogContext} />
        </div>
        <h2 className="module-detail-name">{item.name}</h2>
        <TierDots tier={item.tier} size={8} />
        {catalogs.length > 0 && (
          <span className="module-detail-constellation">
            {catalogs.map((catalog) => catalog.name).join(" · ")}
          </span>
        )}
      </header>

      {subheaderTags.length > 0 && (
        <div className="module-detail-subheader-tags">
          {subheaderTags.map((tag, index) => (
            <Tag key={`${tag.slug}-${index}`} slug={tag.slug} value={tag.value} category={tag.category} />
          ))}
        </div>
      )}

      <div className="module-detail-description">
        <RichText text={item.description} />
      </div>

      <ModuleTagList module={item} className="module-detail-tag-list" />
    </article>
  )
}
