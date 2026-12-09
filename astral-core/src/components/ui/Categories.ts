import type { ComponentType, SVGProps } from "react"
import ClockIcon from "../../assets/icons/ClockIcon"
import LockIcon from "../../assets/icons/LockIcon"
import ExclamationIcon from "../../assets/icons/ExclamationIcon"

export interface TagCategoryPreset {
  /** Pill background color. */
  bg: string
  /** Pill text + icon color. */
  fg: string
  /** Pill border color. Use a transparent value to suppress the outline. */
  border: string
  /** Optional leading icon. Rendered in `fg` color. */
  icon?: ComponentType<SVGProps<SVGSVGElement>>
  /** Fallback tooltip when the DB tag has no `description`. */
  defaultTooltip?: string
}

/**
 * Registry of visual categories.
 * `public.tags.category` values must match a key here to receive custom
 * styling. Anything unrecognized falls back to `DEFAULT_TAG_PRESET`.
 */
export const TAG_CATEGORIES: Record<string, TagCategoryPreset> = {
  reaction: {
    bg: "#e67e22",
    fg: "#ffffff",
    border: "rgba(255, 255, 255, 0.2)",
    icon: ClockIcon,
    defaultTooltip: "Allows user to act out of turn.",
  },

  restriction: {
    bg: "#1e3a5f",
    fg: "#ffffff",
    border: "#facc15",
    icon: LockIcon,
    defaultTooltip:
      "Can't be activated unless the following requirements are met:",
  },

  requirement: {
    bg: "#166534",
    fg: "#ffffff",
    border: "#facc15",
    icon: ExclamationIcon,
    defaultTooltip:
      "This won't be activated unless the following cost is paid:",
  },
}

export const DEFAULT_TAG_PRESET: TagCategoryPreset = {
  bg: "#3b82f6",                              // light blue
  fg: "#ffffff",
  border: "rgba(255, 255, 255, 0.18)",
}

export function getTagPreset(category?: string | null): TagCategoryPreset {
  if (!category) return DEFAULT_TAG_PRESET
  return TAG_CATEGORIES[category] ?? DEFAULT_TAG_PRESET
}