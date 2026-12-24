import { useEffect, type ReactNode } from "react"
import { useTagStore } from "../../db/store/TagStore"
import { interpolate } from "../../services/template"
import HoverPopup from "./HoverPopup"
import RichText from "./RichText"
import { getTagPreset } from "./Categories"
import type { Tag as TagModel } from "../../types/Types"
import "../styles/Tag.scss"

export interface TagProps {
  slug: string
  value?: ReactNode
  values?: Record<string, string | number>
  children?: ReactNode
  onClick?: (tag: TagModel | undefined) => void
  className?: string
  bgColor?: string
  fgColor?: string
  borderColor?: string
  category?: string
  nonInteractive?: boolean
}

export default function Tag({
  slug,
  value,
  values,
  children,
  onClick,
  className,
  bgColor,
  fgColor,
  borderColor,
  category,
  nonInteractive = false,
}: TagProps) {
  const loaded = useTagStore((s) => s.loaded)
  const loadTags = useTagStore((s) => s.loadTags)
  const tag = useTagStore((s) => s.tagsBySlug[slug])

  useEffect(() => {
    if (!loaded) void loadTags()
  }, [loaded, loadTags])

  const effectiveCategory = category ?? tag?.category ?? null
  const preset = getTagPreset(effectiveCategory)
  const label = children ?? tag?.name ?? slug

  const interpolationValues = {
    ...values,
    ...(typeof value === "string" || typeof value === "number"
      ? { value }
      : {}),
  }
  const rawTooltip = tag?.description || preset.defaultTooltip || null
  const tooltipText = rawTooltip
    ? interpolate(rawTooltip, interpolationValues)
    : null

  const Icon = preset.icon
  const bg = bgColor ?? tag?.bg_color ?? preset.bg
  const fg = fgColor ?? tag?.text_color ?? preset.fg
  const border = borderColor ?? tag?.border_color ?? preset.border
  const hasValue = value !== undefined && value !== null && value !== ""

  const handleClick = () => {
    if (onClick) return onClick(tag)
    if (tag?.wiki_slug) {
      window.location.href = `/wiki/${tag.wiki_slug}`
    } else {
      console.warn(`[Tag] No wiki_slug for "${slug}"`)
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault()
      handleClick()
    }
  }

  const interactiveProps = nonInteractive
    ? {}
    : {
        role: "button" as const,
        tabIndex: 0,
        onClick: handleClick,
        onKeyDown: handleKeyDown,
      }

  const pill = (
    <span
      className={
        "tag" +
        (Icon ? " tag--with-icon" : "") +
        (nonInteractive ? " tag--static" : "") +
        (className ? ` ${className}` : "")
      }
      style={
        {
          "--tag-bg": bg,
          "--tag-fg": fg,
          "--tag-border": border,
        } as React.CSSProperties
      }
      {...interactiveProps}
    >
      {Icon && <Icon className="tag-icon" aria-hidden="true" />}
      <span className="tag-label">{label}</span>
      {hasValue && <span className="tag-value">{value}</span>}
    </span>
  )

  if (!tooltipText) return pill

  return (
    <HoverPopup
      content={
        <div>
          <div className="tag-tooltip-title">
            {tag?.name ?? (effectiveCategory ?? slug)}
          </div>
          <div className="tag-tooltip-body">
            <RichText text={tooltipText} values={interpolationValues} />
          </div>
          {tag?.wiki_slug && (
            <div className="tag-tooltip-hint">Click to read more →</div>
          )}
        </div>
      }
    >
      {pill}
    </HoverPopup>
  )
}
