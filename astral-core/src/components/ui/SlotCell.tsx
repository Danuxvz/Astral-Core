import type { Module } from "../../types/Types"
import ModuleIcon from "./ModuleIcon"
import RichText from "./RichText"
import Tag from "./Tag"
import TierDots from "./TierDots"
import HoverPopup from "./HoverPopup"
import "../styles/SlotCell.scss"

export interface SlotCellProps {
  module: Module | null
  index: number
  mode?: "view" | "edit"
  onClick?: () => void
  onRemove?: () => void
  draggable?: boolean
  onDragStart?: (e: React.DragEvent) => void
  onDragOver?: (e: React.DragEvent) => void
  onDrop?: (e: React.DragEvent) => void
}

function ModulePreview({ module }: { module: Module }) {
  return (
    <div className="slot-module-preview">
      <div className="slot-module-preview-header">
        <ModuleIcon icon={module.icon} alt="" size={22} />
        <span className="slot-module-preview-name">{module.name}</span>
        <TierDots tier={module.tier} size={7} />
      </div>
      {module.description && (
        <div className="slot-module-preview-desc">
          <RichText text={module.description} />
        </div>
      )}
      {module.tags && module.tags.length > 0 && (
        <div className="slot-module-preview-tags">
          {module.tags.map((slug) => (
            <Tag key={slug} slug={slug} />
          ))}
        </div>
      )}
    </div>
  )
}

export default function SlotCell({
  module,
  index,
  mode = "view",
  onClick,
  onRemove,
  draggable = false,
  onDragStart,
  onDragOver,
  onDrop,
}: SlotCellProps) {
  const isEdit = mode === "edit"

  if (!module) {
    if (!isEdit) {
      return (
        <div
          className="slot-cell slot-cell--empty"
          aria-label="Empty slot"
          title={`Slot ${index + 1}`}
        >
          <span className="slot-cell-empty-mark">·</span>
        </div>
      )
    }
    return (
      <button
        type="button"
        className="slot-cell slot-cell--empty slot-cell--editable"
        onClick={onClick}
        aria-label={`Añadir módulo al slot ${index + 1}`}
      >
        <span className="slot-cell-add">+</span>
      </button>
    )
  }

  const cell = (
    <div
      className={
        "slot-cell slot-cell--filled" +
        (isEdit ? " slot-cell--editable" : "")
      }
      onClick={isEdit ? onClick : undefined}
      draggable={isEdit && draggable}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      <ModuleIcon icon={module.icon} alt={module.name} size={24} />
      {isEdit && onRemove && (
        <button
          type="button"
          className="slot-cell-remove"
          onClick={(e) => {
            e.stopPropagation()
            onRemove()
          }}
          aria-label={`Quitar ${module.name}`}
        >
          ×
        </button>
      )}
    </div>
  )

  return (
    <HoverPopup
      content={<ModulePreview module={module} />}
      maxWidth={320}
    >
      {cell}
    </HoverPopup>
  )
}