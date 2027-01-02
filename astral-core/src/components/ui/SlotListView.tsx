import { useEffect, useMemo } from "react"
import type { Module, SkillModule } from "../../types/Types"
import CatalogModuleIcon from "./CatalogModuleIcon"
import RichText from "./RichText"
import ModuleTagList from "./ModuleTagList"
import { useCatalogsForModule, useCatalogStore } from "../../db/store/CatalogStore"
import "../styles/SlotListView.scss"

type GridSlot = (SkillModule & { module: Module }) | null

export interface SlotListViewProps {
  slots: GridSlot[]
  className?: string
  onModuleClick?: (slot: NonNullable<GridSlot>, index: number) => void
  /** Show only the precise version used by this slot instead of all module memberships. */
  versionLabelMode?: "all" | "selected"
}

interface Node { index: number; slot: GridSlot; children: Node[] }
interface FlatNode { node: Node; depth: number }

function buildTree(slots: GridSlot[]): Node[] {
  const roots: Node[] = []
  const stack: Node[] = []
  slots.forEach((slot, index) => {
    const type = slot?.module?.module_type
    if (!slot?.module) return
    const node: Node = { index, slot, children: [] }
    if (type === "range") {
      if (stack.length > 0) stack[stack.length - 1].children.push(node)
      else roots.push(node)
      stack.push(node)
      return
    }
    if (stack.length > 0) stack[stack.length - 1].children.push(node)
    else roots.push(node)
  })
  return roots
}

function flattenTree(nodes: Node[], depth = 0, output: FlatNode[] = []): FlatNode[] {
  for (const node of nodes) {
    output.push({ node, depth })
    flattenTree(node.children, depth + 1, output)
  }
  return output
}

function SlotListRow({
  node, depth, last, onClick, versionLabelMode,
}: { node: Node; depth: number; last: boolean; onClick?: () => void; versionLabelMode: "all" | "selected" }) {
  const module = node.slot?.module
  const moduleId = module?.id ?? ""
  const catalogs = useCatalogsForModule(moduleId)
  // useCatalogsForModule intentionally excludes the central Abyssal catalog.
  // Resolve the selected source through the complete catalogById index instead.
  const sourceCatalog = useCatalogStore((state) =>
    state.catalogById[module?.source_catalog_id ?? ""] ?? null
  )
  if (!module) return null
  const sourceIsAbyssal = sourceCatalog?.is_central === true
  const itemVariant = Boolean(node.slot?.item_variant)
  const catalogNames = itemVariant
    ? "Item"
    : versionLabelMode === "selected"
      ? (sourceCatalog ? (sourceIsAbyssal ? "Abyssal" : sourceCatalog.name) : "Base")
      : catalogs
          .filter((catalog) => !catalog.is_central && !/abyss|abiss|abismo/i.test(catalog.name))
          .map((catalog) => catalog.name)
          .join(" · ")

  const content = <>
    <div className="slot-list-icon"><CatalogModuleIcon module={module} alt="" size={30} catalogContext={itemVariant ? null : sourceCatalog} colorless={itemVariant} whiteTint={itemVariant} allowAbyssalTint={versionLabelMode === "selected" && sourceIsAbyssal} /></div>
    <div className="slot-list-body">
      <div className="slot-list-title">{module.name}</div>
      {module.description && <div className="slot-list-desc"><RichText text={module.description} /></div>}
      <ModuleTagList module={module} className="slot-list-tags" />
    </div>
    {catalogNames && <span className="slot-list-constellation">{catalogNames}</span>}
    {onClick && <span className="slot-list-open-indicator" aria-hidden="true">›</span>}
  </>
  const className = `slot-list-row slot-list-row--${module.module_type}${last ? " is-last" : ""}${onClick ? " is-interactive" : ""}`
  const style = { paddingLeft: `${0.45 + depth * 1.1}rem` }

  return onClick
    ? <div
        className={className}
        style={style}
        role="button"
        tabIndex={0}
        onClick={onClick}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault()
            onClick()
          }
        }}
        aria-label={`Choose version for ${module.name}`}
      >{content}</div>
    : <div className={className} style={style}>{content}</div>
}

export default function SlotListView({ slots, className = "", onModuleClick, versionLabelMode = "all" }: SlotListViewProps) {
  const catalogsLoaded = useCatalogStore((state) => state.loaded)
  const loadCatalogs = useCatalogStore((state) => state.loadCatalogs)
  useEffect(() => { if (!catalogsLoaded) void loadCatalogs() }, [catalogsLoaded, loadCatalogs])
  const rows = useMemo(() => flattenTree(buildTree(slots)), [slots])

  if (rows.length === 0) return <div className={`slot-list-empty ${className}`.trim()}>No modules yet.</div>
  return <div className={`slot-list-view ${className}`.trim()}>
    {rows.map(({ node, depth }, index) => (
      <SlotListRow
        key={node.index}
        node={node}
        depth={depth}
        last={index === rows.length - 1}
        onClick={onModuleClick && node.slot ? () => onModuleClick(node.slot as NonNullable<GridSlot>, node.index) : undefined}
        versionLabelMode={versionLabelMode}
      />
    ))}
  </div>
}
