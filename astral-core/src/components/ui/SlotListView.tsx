import { useEffect, useMemo } from "react"
import type { Module, SkillModule } from "../../types/Types"
import CatalogModuleIcon from "./CatalogModuleIcon"
import RichText from "./RichText"
import ModuleTagList from "./ModuleTagList"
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

interface FlatNode {
  node: Node
  depth: number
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

function flattenTree(nodes: Node[], depth = 0, output: FlatNode[] = []): FlatNode[] {
  for (const node of nodes) {
    output.push({ node, depth })
    flattenTree(node.children, depth + 1, output)
  }
  return output
}

function SlotListRow({ node, depth, last }: { node: Node; depth: number; last: boolean }) {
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
    <div
      className={`slot-list-row slot-list-row--${module.module_type}${last ? " is-last" : ""}`}
      style={{ paddingLeft: `${0.45 + depth * 1.1}rem` }}
    >
      <div className="slot-list-icon">
        <CatalogModuleIcon module={module} alt="" size={30} />
      </div>
      <div className="slot-list-body">
        <div className="slot-list-title">{module.name}</div>
        {module.description && (
          <div className="slot-list-desc">
            <RichText text={module.description} />
          </div>
        )}
        <ModuleTagList module={module} className="slot-list-tags" />
      </div>
      {catalogNames && <span className="slot-list-constellation">{catalogNames}</span>}
    </div>
  )
}

export default function SlotListView({ slots, className = "" }: SlotListViewProps) {
  const catalogsLoaded = useCatalogStore((state) => state.loaded)
  const loadCatalogs = useCatalogStore((state) => state.loadCatalogs)

  useEffect(() => {
    if (!catalogsLoaded) void loadCatalogs()
  }, [catalogsLoaded, loadCatalogs])

  const rows = useMemo(() => flattenTree(buildTree(slots)), [slots])

  if (rows.length === 0) {
    return <div className={`slot-list-empty ${className}`.trim()}>No modules yet.</div>
  }

  return (
    <div className={`slot-list-view ${className}`.trim()}>
      {rows.map(({ node, depth }, index) => (
        <SlotListRow key={node.index} node={node} depth={depth} last={index === rows.length - 1} />
      ))}
    </div>
  )
}
