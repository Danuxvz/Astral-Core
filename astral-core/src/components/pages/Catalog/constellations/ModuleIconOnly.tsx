import type { Catalog, Module } from "../../../../types/Types"
import CatalogModuleIcon from "../../../ui/CatalogModuleIcon"
import HoverPopup from "../../../ui/HoverPopup"
import RichText from "../../../ui/RichText"
import TierDots from "../../../ui/TierDots"

interface ModuleIconOnlyProps {
  module: Module
  catalog?: Catalog | null
  onClick: () => void
  selected?: boolean
  disabled?: boolean
  dimmed?: boolean
}

export default function ModuleIconOnly({
  module,
  catalog,
  onClick,
  selected = false,
  disabled = false,
  dimmed = false,
}: ModuleIconOnlyProps) {
  const allowAbyssalTint = catalog?.is_central === true

  return (
    <HoverPopup
      content={
        <div className="module-icon-only-preview">
          <div className="module-icon-only-preview-header">
            <CatalogModuleIcon
              module={module}
              alt=""
              size={22}
              catalogContext={catalog}
              allowAbyssalTint={allowAbyssalTint}
            />
            <span className="module-icon-only-preview-name">{module.name}</span>
            <TierDots tier={module.tier} size={7} />
          </div>
          {module.description && (
            <div className="module-icon-only-preview-desc">
              <RichText text={module.description} />
            </div>
          )}
        </div>
      }
      maxWidth={320}
    >
      <button
        type="button"
        className={"module-icon-only" + (selected ? " is-selected" : "") + (dimmed ? " is-dimmed" : "")}
        onClick={onClick}
        aria-label={module.name}
        aria-pressed={selected}
        disabled={disabled}
      >
        <CatalogModuleIcon
          module={module}
          alt=""
          size={36}
          catalogContext={catalog}
          allowAbyssalTint={allowAbyssalTint}
        />
      </button>
    </HoverPopup>
  )
}
