import type { Module } from "../../types/Types"
import CatalogModuleIcon from "./CatalogModuleIcon"
import RichText from "./RichText"
import TierDots from "./TierDots"
import HoverPopup from "./HoverPopup"
import ModuleTagList from "./ModuleTagList"
import InvocationNpcSummary from "./InvocationNpcSummary"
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
  colorlessIcon?: boolean
  /** Selected catalog version for this skill slot, if any. */
  catalogId?: string | null
  /** This slot uses the standalone Item version. */
  itemVariant?: boolean
  /** Requested icon size. The rendered icon is capped to fit the fixed slot. */
  iconSize?: number
}

function ModulePreview({ module, colorlessIcon, catalogId, itemVariant }: { module: Module; colorlessIcon: boolean; catalogId?: string | null; itemVariant: boolean }) {
  return (
    <div className="slot-module-preview">
      <div className="slot-module-preview-header">
        <CatalogModuleIcon module={module} size={22} alt="" colorless={colorlessIcon || itemVariant} whiteTint={itemVariant} catalogId={catalogId} allowAbyssalTint={Boolean(catalogId)} />
        <span className="slot-module-preview-name">{module.name}</span>
        <TierDots tier={module.tier} size={7} />
      </div>
      {module.description && (
        <div className="slot-module-preview-desc">
          <RichText text={module.description} />
        </div>
      )}
      <ModuleTagList module={module} className="slot-module-preview-tags" />
      {module.invocation_npc_id && <InvocationNpcSummary npcId={module.invocation_npc_id} />}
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
  colorlessIcon = false,
  catalogId,
  itemVariant = false,
  iconSize = 24,
}: SlotCellProps) {
  const isEdit = mode === "edit"
  const displayIconSize = Math.min(Math.max(iconSize, 0), 36)

  if (!module) {
    if (!isEdit) {
      return (
        <div className="slot-cell slot-cell--empty" aria-label="Empty slot" title={`Slot ${index + 1}`}>
          <span className="slot-cell-empty-mark">·</span>
        </div>
      )
    }
    return (
      <button type="button" className="slot-cell slot-cell--empty slot-cell--editable" onClick={onClick} aria-label={`Añadir módulo al slot ${index + 1}`}>
        <span className="slot-cell-add">+</span>
      </button>
    )
  }

  const cell = (
    <div
      className={"slot-cell slot-cell--filled" + (isEdit ? " slot-cell--editable" : "")}
      onClick={isEdit ? onClick : undefined}
      onDragOver={onDragOver}
      onDrop={onDrop}
    >
      {isEdit && draggable && (
        <span
          className="slot-cell-drag-surface"
          draggable
          onDragStart={onDragStart}
          aria-hidden="true"
        />
      )}
      <span className="slot-cell-module-content">
        <CatalogModuleIcon module={module} alt={module.name} size={displayIconSize} colorless={colorlessIcon || itemVariant} whiteTint={itemVariant} catalogId={catalogId} allowAbyssalTint={Boolean(catalogId)} />
      </span>
      {isEdit && onRemove && (
        <button type="button" className="slot-cell-remove" onClick={(event) => { event.stopPropagation(); onRemove() }} aria-label={`Quitar ${module.name}`}>
          ×
        </button>
      )}
    </div>
  )

  return (
    <HoverPopup content={<ModulePreview module={module} colorlessIcon={colorlessIcon} catalogId={catalogId} itemVariant={itemVariant} />} maxWidth={340}>
      {cell}
    </HoverPopup>
  )
}
