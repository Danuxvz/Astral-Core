import { useEffect, useMemo, useState, type ReactNode } from "react"
import type { Catalog, CharacterModule, LocalContent, Module, Tag as TagModel } from "../../../../types/Types"
import CatalogModuleIcon from "../../../ui/CatalogModuleIcon"
import Tag from "../../../ui/Tag"
import ModuleTagList from "../../../ui/ModuleTagList"
import InvocationNpcSummary from "../../../ui/InvocationNpcSummary"
import RichText from "../../../ui/RichText"
import TierDots from "../../../ui/TierDots"
import { useCatalogStore } from "../../../../db/store/CatalogStore"
import { useTagStore } from "../../../../db/store/TagStore"
import { useCharacterStore } from "../../../../manager/CharacterStore"
import { resolveItemModuleVariant, resolveModuleVariant } from "../../../../services/moduleVariants"
import "../../../styles/DetailPanel.scss"
import "../../../styles/CatalogVariantControls.scss"

// Keep the fallback stable. Returning a new [] from a Zustand selector makes
// useSyncExternalStore observe a different snapshot on every read.
const EMPTY_CHARACTER_MODULE_ROWS: LocalContent<CharacterModule>[] = []

interface ModuleDetailProps {
  item: Module
  catalogContext?: Catalog | null
  fixedCatalogId?: string | null
  fixedCatalogContext?: boolean
  /** Adds the standalone Item version as another selectable version tab. */
  allowItemVariant?: boolean
  /** Base is the default constellation in this context, so omit a duplicate Base tab. */
  hideBaseVersion?: boolean
  /** Current per-slot Item-version selection, controlled by the caller. */
  itemVariant?: boolean
  onItemVariantChange?: (isItemVariant: boolean) => void
  onVariantChange?: (catalogId: string | null) => void
  /** Restricts version tabs to the copies owned by a character. Null represents the base copy. */
  availableCatalogIds?: (string | null)[]
}
interface DerivedTag { slug: string; value?: ReactNode; category?: string }

function deriveSubheaderTags(module: Module, tagsBySlug: Record<string, TagModel>): DerivedTag[] {
  const out: DerivedTag[] = []
  if (module.module_type === "range" && module.range_type) {
    const known = tagsBySlug[module.range_type]
    out.push(known?.category === "range" ? { slug: module.range_type, value: module.range_value } : { slug: module.range_type, value: module.range_value, category: "range" })
  } else if (module.module_type === "effect") {
    if (module.element) out.push({ slug: module.element })
    if (module.duration) out.push({ slug: module.duration, category: "duration" })
  } else if (module.module_type === "special" && module.timing) out.push({ slug: module.timing, category: "special" })
  return out
}
function getOwnedCatalogId(ownership: { catalog_id?: string | null; source?: string; source_id?: string | null }): string | null {
  return ownership.catalog_id ?? (ownership.source === "catalog" ? ownership.source_id ?? null : null)
}
function isCentralCatalog(catalog: Catalog | null | undefined): boolean {
  return Boolean(catalog && (catalog.is_central || /abyss|abiss|abismo/i.test(catalog.name)))
}

export default function ModuleDetail({
  item,
  catalogContext,
  fixedCatalogId,
  fixedCatalogContext = false,
  allowItemVariant = false,
  hideBaseVersion = false,
  itemVariant,
  onItemVariantChange,
  onVariantChange,
  availableCatalogIds,
}: ModuleDetailProps) {
  const catalogs = useCatalogStore((state) => state.catalogs)
  const catalogLoaded = useCatalogStore((state) => state.loaded)
  const loadCatalogs = useCatalogStore((state) => state.loadCatalogs)
  const tagLoaded = useTagStore((state) => state.loaded)
  const loadTags = useTagStore((state) => state.loadTags)
  const tagsBySlug = useTagStore((state) => state.tagsBySlug)
  const characterModuleRows = useCharacterStore((state) => state.data?.modules) ?? EMPTY_CHARACTER_MODULE_ROWS
  const isItemVariant = Boolean(itemVariant ?? item.source_item_variant)

  // Self Core can open the same base module from multiple owned constellations.
  // Resolve those copies into version tabs rather than pinning the detail modal
  // to whichever duplicate icon happened to be clicked.
  const autoOwnedCatalogIds = useMemo(() => [...new Set(characterModuleRows
    .filter((row) => row.module_id === item.id)
    .map(getOwnedCatalogId))], [characterModuleRows, item.id])
  const resolvedAvailableCatalogIds = availableCatalogIds
    ?? (fixedCatalogContext && autoOwnedCatalogIds.length > 0 ? autoOwnedCatalogIds : undefined)
  const showOwnedVersions = fixedCatalogContext && (resolvedAvailableCatalogIds?.length ?? 0) > 1
  const effectiveFixedContext = fixedCatalogContext && !showOwnedVersions
  const availableCatalogIdSet = useMemo(
    () => resolvedAvailableCatalogIds === undefined ? null : new Set(resolvedAvailableCatalogIds.filter((id): id is string => Boolean(id))),
    [resolvedAvailableCatalogIds],
  )
  const showBaseVersion = !hideBaseVersion && (resolvedAvailableCatalogIds === undefined || resolvedAvailableCatalogIds.includes(null))
  const memberships = useMemo(() => catalogs
    .filter((catalog) => (catalog.modules ?? []).includes(item.id) && (!availableCatalogIdSet || availableCatalogIdSet.has(catalog.id)))
    .sort((a, b) => {
      // Always list normal constellations before Abyssal, even if a legacy
      // module's origin_catalog_id happens to point at the central catalog.
      if (isCentralCatalog(a) !== isCentralCatalog(b)) return isCentralCatalog(a) ? 1 : -1
      if (a.id === item.origin_catalog_id) return -1
      if (b.id === item.origin_catalog_id) return 1
      return (a.alignment_position ?? Number.MAX_SAFE_INTEGER) - (b.alignment_position ?? Number.MAX_SAFE_INTEGER) || a.name.localeCompare(b.name)
    }), [catalogs, item.id, item.origin_catalog_id, availableCatalogIdSet])
  const effectiveFixedCatalogId = fixedCatalogId ?? catalogContext?.id ?? null
  const defaultConstellationId = (item.origin_catalog_id
    && !isCentralCatalog(catalogs.find((catalog) => catalog.id === item.origin_catalog_id))
    ? item.origin_catalog_id
    : null)
    ?? memberships.find((catalog) => !isCentralCatalog(catalog))?.id
    ?? memberships[0]?.id
    ?? null
  const hasExplicitSourceSelection = Object.prototype.hasOwnProperty.call(item, "source_catalog_id")
  const requestedCatalogId = catalogContext?.id
    ?? (resolvedAvailableCatalogIds?.includes(null)
      ? null
      : hasExplicitSourceSelection
        ? item.source_catalog_id ?? (hideBaseVersion ? defaultConstellationId : null)
        : defaultConstellationId)
  const initialCatalogId = effectiveFixedContext
    ? effectiveFixedCatalogId
    : resolvedAvailableCatalogIds === undefined
      ? requestedCatalogId
      : requestedCatalogId !== null && availableCatalogIdSet?.has(requestedCatalogId)
        ? requestedCatalogId
        : memberships[0]?.id ?? null
  const [selectedCatalogId, setSelectedCatalogId] = useState<string | null>(initialCatalogId)

  useEffect(() => { if (!catalogLoaded) void loadCatalogs() }, [catalogLoaded, loadCatalogs])
  useEffect(() => { if (!tagLoaded) void loadTags() }, [tagLoaded, loadTags])
  useEffect(() => { setSelectedCatalogId(effectiveFixedCatalogId ?? initialCatalogId) }, [item.id, effectiveFixedCatalogId, initialCatalogId])

  const selectedCatalog = isItemVariant
    ? null
    : effectiveFixedContext
      ? catalogContext ?? catalogs.find((catalog) => catalog.id === effectiveFixedCatalogId) ?? null
      : selectedCatalogId ? memberships.find((catalog) => catalog.id === selectedCatalogId) ?? catalogs.find((catalog) => catalog.id === selectedCatalogId) ?? null : null
  // The Item version inherits the base module when no Item overlay exists. Its
  // icon remains white because it is not associated with a constellation.
  const activeModule = isItemVariant
    ? resolveItemModuleVariant(item)
    : resolveModuleVariant(item, effectiveFixedContext ? effectiveFixedCatalogId : selectedCatalogId)
  const subheaderTags = useMemo(() => deriveSubheaderTags(activeModule, tagsBySlug), [activeModule, tagsBySlug])
  const showConstellationTabs = !effectiveFixedContext && (showBaseVersion || memberships.length > 0)
  const showVersionTabs = allowItemVariant || showConstellationTabs

  const chooseConstellationVersion = (catalogId: string | null) => {
    onItemVariantChange?.(false)
    setSelectedCatalogId(catalogId)
    onVariantChange?.(catalogId)
  }

  return <article className="module-detail">
    <header className="module-detail-header">
      <div className="module-detail-icon"><CatalogModuleIcon module={activeModule} alt={activeModule.name} size={64} catalogContext={selectedCatalog} colorless={isItemVariant} whiteTint={isItemVariant} allowAbyssalTint={isCentralCatalog(selectedCatalog)} /></div>
      <h2 className="module-detail-name">{activeModule.name}</h2>
      <TierDots tier={activeModule.tier} size={8} />
    </header>
    {showVersionTabs && <nav className="module-detail-variant-tabs" aria-label="Module version">
      {showConstellationTabs && <>
        {showBaseVersion && <button type="button" className={`module-detail-variant-tab${!isItemVariant && selectedCatalogId === null ? " is-active" : ""}`} onClick={() => chooseConstellationVersion(null)} aria-pressed={!isItemVariant && selectedCatalogId === null}>Base</button>}
        {memberships.map((catalog) => <button key={catalog.id} type="button" className={`module-detail-variant-tab${!isItemVariant && catalog.id === selectedCatalogId ? " is-active" : ""}${isCentralCatalog(catalog) ? " is-abyssal" : ""}`} style={{ "--variant-color": catalog.color || "#7aa2f7" } as React.CSSProperties} onClick={() => chooseConstellationVersion(catalog.id)} aria-pressed={!isItemVariant && catalog.id === selectedCatalogId}><span className="module-detail-variant-dot" />{isCentralCatalog(catalog) ? "Abyssal" : catalog.name}</button>)}
      </>}
      {allowItemVariant && <button type="button" className={`module-detail-variant-tab${isItemVariant ? " is-active" : ""}`} onClick={() => { setSelectedCatalogId(null); onItemVariantChange?.(true) }} aria-pressed={isItemVariant}>Item</button>}
    </nav>}
    {subheaderTags.length > 0 && <div className="module-detail-subheader-tags">{subheaderTags.map((tag, index) => <Tag key={`${tag.slug}-${index}`} slug={tag.slug} value={tag.value} category={tag.category} />)}</div>}
    <div className="module-detail-description"><RichText text={activeModule.description} /></div>
    <ModuleTagList module={activeModule} className="module-detail-tag-list" excludeSlugs={subheaderTags.map((tag) => tag.slug)} />
    {activeModule.invocation_npc_id && <InvocationNpcSummary npcId={activeModule.invocation_npc_id} />}
  </article>
}
