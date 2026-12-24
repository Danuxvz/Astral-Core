import { useEffect, useMemo } from "react"
import type { Module, SkillModule } from "../../types/Types"
import CatalogModuleIcon from "./CatalogModuleIcon"
import RichText from "./RichText"
import Tag from "./Tag"
import {
  isRangeDefenseTag,
  isStatRequirementTag,
  RANGE_DEFENSE_LABELS,
} from "../../services/moduleTagRules"
import {
  useCatalogsForModule,
  useCatalogStore,
  useIsModuleAbyssal,
} from "../../db/store/CatalogStore"
import "../styles/SlotListView.scss"

type GridSlot = (SkillModule & { module: Module }) | null

export interface SlotListViewProps {
  slots: GridSlot[]
  className?: string
}

interface Node {
  index: number
  slot: GridSlot
  children: Node[]
}

function buildTree(slots: GridSlot[]): Node[] {
  const roots: Node[] = []
  const stack: Node[] = []

  slots.forEach((slot, index) => {
    const type = slot?.module?.module_type
    if (!slot?.module) return

    if (type === "special") {
      roots.push({ index, slot, children: [] })
      return
    }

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

interface SlotListNodeProps {
  node: Node
  depth: number
}

function SlotListNode({ node, depth }: SlotListNodeProps) {
  const module = node.slot?.module
  const moduleId = module?.id ?? ""
  const catalogs = useCatalogsForModule(moduleId)
  const isAbyssal = useIsModuleAbyssal(moduleId)
  const abyssalCatalog = useCatalogStore((state) => state.abyssalCatalog)

  if (!module) return null

  const catalogNames = [
    ...catalogs.map((catalog) => catalog.name),
    ...(isAbyssal && abyssalCatalog ? [abyssalCatalog.name] : []),
  ].join(" · ")

  return (
    <div className="slot-list-node">
      <div
        className={`slot-list-row slot-list-row--${module.module_type}`}
        style={{ marginLeft: depth > 0 ? depth * 16 : 0 }}
      >
        <div className="slot-list-icon">
          <CatalogModuleIcon module={module} alt="" size={28} />
        </div>
        <div className="slot-list-body">
          <div className="slot-list-title">{module.name}</div>
          {module.description && (
            <div className="slot-list-desc">
              <RichText text={module.description} />
            </div>
          )}
          {module.tags && module.tags.length > 0 && (
            <div className="slot-list-tags">
              {module.tags.map((slug) => {
                const isRestriction =
                  isStatRequirementTag(slug) ||
                  (module.module_type === "range" && isRangeDefenseTag(slug))
                const defenseLabel =
                  module.module_type === "range" && isRangeDefenseTag(slug)
                    ? RANGE_DEFENSE_LABELS[slug]
                    : undefined
                return (
                  <Tag
                    key={slug}
                    slug={slug}
                    category={isRestriction ? "restriction" : undefined}
                  >
                    {defenseLabel}
                  </Tag>
                )
              })}
            </div>
          )}
        </div>
        {catalogNames && (
          <span className="slot-list-constellation">{catalogNames}</span>
        )}
      </div>
      {node.children.length > 0 && (
        <div className="slot-list-children">
          {node.children.map((child) => (
            <SlotListNode key={child.index} node={child} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  )
}

export default function SlotListView({
  slots,
  className = "",
}: SlotListViewProps) {
  const catalogsLoaded = useCatalogStore((state) => state.loaded)
  const loadCatalogs = useCatalogStore((state) => state.loadCatalogs)

  useEffect(() => {
    if (!catalogsLoaded) void loadCatalogs()
  }, [catalogsLoaded, loadCatalogs])

  const tree = useMemo(() => buildTree(slots), [slots])

  if (tree.length === 0) {
    return (
      <div className={`slot-list-empty ${className}`.trim()}>
        No modules yet.
      </div>
    )
  }

  return (
    <div className={`slot-list-view ${className}`.trim()}>
      {tree.map((node) => (
        <SlotListNode key={node.index} node={node} depth={0} />
      ))}
    </div>
  )
}
