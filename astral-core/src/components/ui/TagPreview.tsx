import { getTagPreset } from "./Categories"
import { interpolate } from "../../services/template"
import RichText from "./RichText"
import "../styles/Tag.scss"

export interface TagPreviewProps {
  name?: string
  slug?: string
  category?: string | null
  bgColor?: string | null
  textColor?: string | null
  borderColor?: string | null
  /** Optional value chip shown inside the pill. */
  value?: string
  /** Also render the hover-tooltip contents below the pill. */
  showTooltipContent?: boolean
  /** Description text for the tooltip mock. Falls back to preset default. */
  description?: string
  /** Show the "Click to read more →" hint (mirrors `wiki_slug` presence). */
  hasWiki?: boolean
}

export default function TagPreview({
  name,
  slug,
  category,
  bgColor,
  textColor,
  borderColor,
  value,
  showTooltipContent = false,
  description,
  hasWiki = false,
}: TagPreviewProps) {
  const preset = getTagPreset(category)
  const bg = bgColor || preset.bg
  const fg = textColor || preset.fg
  const border = borderColor || preset.border
  const Icon = preset.icon
  const label = name || slug || "preview"

  const rawTooltip = description || preset.defaultTooltip || null
  const tooltipBody = rawTooltip
    ? interpolate(rawTooltip, value !== undefined ? { value } : undefined)
    : null

  const pill = (
    <span className="tag-group">
      <span
        className={"tag tag--static" + (Icon ? " tag--with-icon" : "")}
        style={
          {
            "--tag-bg": bg,
            "--tag-fg": fg,
            "--tag-border": border,
          } as React.CSSProperties
        }
      >
        {Icon && <Icon className="tag-icon" aria-hidden="true" />}
        <span className="tag-label">{label}</span>
        {value && <span className="tag-value">{value}</span>}
      </span>
    </span>
  )

  if (!showTooltipContent) return pill

  return (
    <div className="tag-preview-with-tooltip">
      {pill}
      {tooltipBody && (
        <div className="tag-preview-tooltip" aria-hidden="true">
          <div className="tag-tooltip-title">{label}</div>
          <div className="tag-tooltip-body">
            <RichText text={tooltipBody} />
          </div>
          {hasWiki && (
            <div className="tag-tooltip-hint">Click to read more →</div>
          )}
        </div>
      )}
    </div>
  )
}
