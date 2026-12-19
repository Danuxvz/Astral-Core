import type { Module } from "../../../../types/Types"
import ModuleIcon from "../../../ui/ModuleIcon"
import HoverPopup from "../../../ui/HoverPopup"
import RichText from "../../../ui/RichText"
import Tag from "../../../ui/Tag"
import TierDots from "../../../ui/TierDots"

interface ModuleIconOnlyProps {
  module: Module
  onClick: () => void
  selected?: boolean
}

export default function ModuleIconOnly({
  module,
  onClick,
  selected = false,
}: ModuleIconOnlyProps) {
  return (
    <HoverPopup
      content={
        <div className="module-icon-only-preview">
          <div className="module-icon-only-preview-header">
            <ModuleIcon icon={module.icon} alt="" size={22} />
            <span className="module-icon-only-preview-name">
              {module.name}
            </span>
            <TierDots tier={module.tier} size={7} />
          </div>
          {module.description && (
            <div className="module-icon-only-preview-desc">
              <RichText text={module.description} />
            </div>
          )}
          {module.tags && module.tags.length > 0 && (
            <div className="module-icon-only-preview-tags">
              {module.tags.map((slug) => (
                <Tag key={slug} slug={slug} />
              ))}
            </div>
          )}
        </div>
      }
      maxWidth={320}
    >
      <button
        type="button"
        className={"module-icon-only" + (selected ? " is-selected" : "")}
        onClick={onClick}
        aria-label={module.name}
      >
        <ModuleIcon icon={module.icon} alt="" size={36} />
      </button>
    </HoverPopup>
  )
}