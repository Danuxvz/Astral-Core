import { useMemo } from "react"
import type { Module, SkillModule } from "../../types/Types"
import SlotCell from "./SlotCell"
import "../styles/SlotGrid.scss"

export type GridSlot = (SkillModule & { module: Module }) | null

export interface SlotGridProps {
  slots: GridSlot[]
  mode?: "view" | "edit"
  flat?: boolean
  onSlotClick?: (index: number) => void
  onSlotRemove?: (index: number) => void
  onSlotDrop?: (fromIndex: number, toIndex: number) => void
  className?: string
  /** Suppress constellation tint when modules are used as generic properties. */
  colorlessIcons?: boolean
  /** Item-owned module groups have no constellation affiliation. */
  colorlessRangeGroups?: boolean
  /** Pixel size used for module icons inside each slot. */
  iconSize?: number
}

interface SlotNode { index: number; slot: GridSlot; children: SlotNode[] }

const RANGE_STYLES = [
  { border: "#e67e22", bg: "rgba(230, 126, 34, 0.14)" },
  { border: "#0891b2", bg: "rgba(8, 145, 178, 0.14)" },
  { border: "#8b5cf6", bg: "rgba(139, 92, 246, 0.14)" },
  { border: "#ec4899", bg: "rgba(236, 72, 153, 0.14)" },
  { border: "#f59e0b", bg: "rgba(245, 158, 11, 0.14)" },
]

function buildTree(slots: GridSlot[]): SlotNode[] {
  const roots: SlotNode[] = []
  const stack: SlotNode[] = []
  slots.forEach((slot, index) => {
    const type = slot?.module?.module_type
    if (type === "special") { roots.push({ index, slot, children: [] }); return }
    const node: SlotNode = { index, slot, children: [] }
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

function renderNode(
  node: SlotNode,
  depth: number,
  mode: "view" | "edit",
  colorlessIcons: boolean,
  colorlessRangeGroups: boolean,
  iconSize: number,
  onSlotClick?: (index: number) => void,
  onSlotRemove?: (index: number) => void,
  onSlotDrop?: (from: number, to: number) => void,
): React.ReactNode {
  const type = node.slot?.module?.module_type
  const isRange = type === "range"
  const isEdit = mode === "edit"
  const cell = (
    <SlotCell
      key={node.index}
      module={node.slot?.module ?? null}
      index={node.index}
      mode={mode}
      colorlessIcon={colorlessIcons}
      catalogId={node.slot?.catalog_id ?? node.slot?.module?.source_catalog_id ?? null}
      iconSize={iconSize}
      onClick={onSlotClick ? () => onSlotClick(node.index) : undefined}
      onRemove={onSlotRemove ? () => onSlotRemove(node.index) : undefined}
      draggable={isEdit && !!node.slot?.module}
      onDragStart={isEdit && node.slot?.module ? (event) => {
        event.dataTransfer.setData("text/plain", String(node.index))
        event.dataTransfer.effectAllowed = "move"
      } : undefined}
      onDragOver={isEdit ? (event) => event.preventDefault() : undefined}
      onDrop={isEdit && onSlotDrop ? (event) => {
        event.preventDefault()
        const from = Number(event.dataTransfer.getData("text/plain"))
        if (!Number.isNaN(from) && from !== node.index) onSlotDrop(from, node.index)
      } : undefined}
    />
  )
  if (!isRange) return cell
  const style = RANGE_STYLES[(depth - 1) % RANGE_STYLES.length]
  const rangeStyle = colorlessRangeGroups
    ? { "--range-border": "#526274", "--range-bg": "rgba(83, 101, 122, 0.07)" }
    : { "--range-border": style.border, "--range-bg": style.bg }
  return (
    <div key={`range-${node.index}`} className={`slot-range-group${colorlessRangeGroups ? " is-colorless" : ""}`} style={rangeStyle as React.CSSProperties}>
      {cell}
      {node.children.map((child) => renderNode(child, depth + 1, mode, colorlessIcons, colorlessRangeGroups, iconSize, onSlotClick, onSlotRemove, onSlotDrop))}
    </div>
  )
}

export default function SlotGrid({
  slots,
  mode = "view",
  flat = false,
  onSlotClick,
  onSlotRemove,
  onSlotDrop,
  className = "",
  colorlessIcons,
  colorlessRangeGroups = false,
  iconSize = 24,
}: SlotGridProps) {
  // Constellation tint is the normal presentation in both view and edit modes.
  // Generic item-owned modules explicitly opt out with colorlessIcons={true}.
  const shouldUseColorlessIcons = colorlessIcons ?? false
  const tree = useMemo(() => buildTree(slots), [slots])

  if (flat) {
    return (
      <div className={`slot-grid slot-grid--flat ${className}`.trim()}>
        {slots.map((slot, index) => (
          <SlotCell
            key={index}
            module={slot?.module ?? null}
            index={index}
            mode={mode}
            colorlessIcon={shouldUseColorlessIcons}
            catalogId={slot?.catalog_id ?? slot?.module?.source_catalog_id ?? null}
            iconSize={iconSize}
            onClick={onSlotClick ? () => onSlotClick(index) : undefined}
            onRemove={onSlotRemove ? () => onSlotRemove(index) : undefined}
          />
        ))}
      </div>
    )
  }

  return (
    <div className={`slot-grid ${className}`.trim()}>
      {tree.map((node) => renderNode(node, 1, mode, shouldUseColorlessIcons, colorlessRangeGroups, iconSize, onSlotClick, onSlotRemove, onSlotDrop))}
    </div>
  )
}
