import type { Catalog, Module } from "../../../../types/Types"
import CatalogModuleIcon from "../../../ui/CatalogModuleIcon"
import HoverPopup from "../../../ui/HoverPopup"
import RichText from "../../../ui/RichText"
import TierDots from "../../../ui/TierDots"
import ModuleTagList from "../../../ui/ModuleTagList"
import { resolveModuleVariant } from "../../../../services/moduleVariants"
import "../../../styles/CatalogVariantControls.scss"

interface ModuleIconOnlyProps {
  module: Module
  catalog?: Catalog | null
  onClick: () => void
  selected?: boolean
  disabled?: boolean
  dimmed?: boolean
}

export default function ModuleIconOnly({ module, catalog, onClick, selected = false, disabled = false, dimmed = false }: ModuleIconOnlyProps) {
  const displayed = resolveModuleVariant(module, catalog?.id ?? null)
  return <HoverPopup content={<div className="module-icon-only-preview">
    <div className="module-icon-only-preview-header">
      <CatalogModuleIcon module={displayed} alt="" size={22} catalogContext={catalog} allowAbyssalTint />
      <span className="module-icon-only-preview-name">{displayed.name}</span>
      <TierDots tier={displayed.tier} size={7} />
    </div>
    {displayed.description && <div className="module-icon-only-preview-desc"><RichText text={displayed.description} /></div>}
    <ModuleTagList module={displayed} className="module-icon-only-preview-tags" />
  </div>} maxWidth={340}>
    <button type="button" className={`module-icon-only${selected ? " is-selected" : ""}${dimmed ? " is-dimmed" : ""}`} onClick={onClick} aria-label={displayed.name} aria-pressed={selected} disabled={disabled}>
      <CatalogModuleIcon module={displayed} alt="" size={36} catalogContext={catalog} allowAbyssalTint />
    </button>
  </HoverPopup>
}
