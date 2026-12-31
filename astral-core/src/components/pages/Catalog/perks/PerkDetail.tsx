import { useEffect, useMemo, type ReactNode } from "react"
import type { Perk, PerkType, Tag as TagModel } from "../../../../types/Types"
import ModuleIcon from "../../../ui/ModuleIcon"
import Tag from "../../../ui/Tag"
import RichText from "../../../ui/RichText"
import TierDots from "../../../ui/TierDots"
import {
  useCatalogStore,
  useAstralCoreById,
} from "../../../../db/store/CatalogStore"
import { useTagStore } from "../../../../db/store/TagStore"
import "../../../styles/DetailPanel.scss"

interface PerkDetailProps {
  item: Perk
}

interface DerivedTag {
  slug: string
  value?: ReactNode
}

const TYPE_TAG_SLUG: Partial<Record<PerkType, string>> = {
  Restricción: "restriccion_perk",
}

function deriveSubheaderTags(
  perk: Perk,
  tagsBySlug: Record<string, TagModel>
): DerivedTag[] {
  const out: DerivedTag[] = []

  const typeSlug = TYPE_TAG_SLUG[perk.perk_type]
  if (typeSlug) {
    out.push({ slug: typeSlug })
  }

  // Slot bonus — display for positive (grants) and negative (removes)
  // values. Restricción perks can take slots away (e.g. a perk that
  // costs the character a module slot).
  if (
    perk.slots_bonus !== undefined &&
    perk.slots_bonus !== null &&
    perk.slots_bonus !== 0
  ) {
    const display =
      perk.slots_bonus > 0
        ? `+${perk.slots_bonus} ☐`
        : `${perk.slots_bonus} ☐`
    out.push({ slug: "slot_bonus", value: display })
  }

  const skip = new Set<string>([
    "restriccion_perk",
    "slot_bonus",
    "perk",
    "desventaja",
  ])

  for (const slug of perk.tags ?? []) {
    if (skip.has(slug)) continue

    const cat = tagsBySlug[slug]?.category
    if (slug === "cost" || cat === "restriction" || cat === "requirement") {
      out.push({ slug })
    }
  }

  return out
}

export default function PerkDetail({ item }: PerkDetailProps) {
  const catalogLoaded = useCatalogStore((s) => s.loaded)
  const loadCatalogs = useCatalogStore((s) => s.loadCatalogs)
  const astralCore = useAstralCoreById(item.astral_core_id)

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

  const astralLabel = item.astral_core_id ? astralCore?.name ?? "Astral Core" : "Sin Astral Core"

  // Perk's own icon first, astral core's icon as fallback.
  const icon = item.icon || astralCore?.icon

  return (
    <article className="module-detail">
      <header className="module-detail-header">
        {icon && (
          <div className="module-detail-icon">
            <ModuleIcon icon={icon} alt="" size={64} />
          </div>
        )}

        <h2 className="module-detail-name">{item.name}</h2>

        <TierDots tier={item.tier} size={8} />

        {astralLabel && (
          <span className="module-detail-constellation">
            {astralLabel}
          </span>
        )}
      </header>

      {subheaderTags.length > 0 && (
        <div className="module-detail-subheader-tags">
          {subheaderTags.map((t, i) => (
            <Tag key={`${t.slug}-${i}`} slug={t.slug} value={t.value} />
          ))}
        </div>
      )}

      <div className="module-detail-description">
        <RichText text={item.description} />
      </div>

      {item.tags && item.tags.length > 0 && (
        <div className="module-detail-tag-list">
          {item.tags.map((slug) => (
            <Tag key={slug} slug={slug} />
          ))}
        </div>
      )}
    </article>
  )
}