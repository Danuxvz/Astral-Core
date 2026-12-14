import { useMemo } from "react"
import type { Module, SkillModule } from "../../types/Types"
import ModuleIcon from "./ModuleIcon"
import RichText from "./RichText"
import Tag from "./Tag"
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

function renderNode(node: Node, depth: number): React.ReactNode {
  const m = node.slot?.module
  if (!m) return null

  return (
    <div key={node.index} className="slot-list-node">
      <div
        className={`slot-list-row slot-list-row--${m.module_type}`}
        style={{ marginLeft: depth > 0 ? depth * 16 : 0 }}
      >
        <div className="slot-list-icon">
          <ModuleIcon icon={m.icon} alt="" size={28} />
        </div>
        <div className="slot-list-body">
          <div className="slot-list-title">{m.name}</div>
          {m.description && (
            <div className="slot-list-desc">
              <RichText text={m.description} />
            </div>
          )}
          {m.tags && m.tags.length > 0 && (
            <div className="slot-list-tags">
              {m.tags.map((slug) => (
                <Tag key={slug} slug={slug} />
              ))}
            </div>
          )}
        </div>
      </div>
      {node.children.length > 0 && (
        <div className="slot-list-children">
          {node.children.map((c) => renderNode(c, depth + 1))}
        </div>
      )}
    </div>
  )
}

export default function SlotListView({
  slots,
  className = "",
}: SlotListViewProps) {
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
      {tree.map((node) => renderNode(node, 0))}
    </div>
  )
}