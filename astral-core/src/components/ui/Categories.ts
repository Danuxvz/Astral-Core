import type { ComponentType, SVGProps } from "react"
import ClockIcon from "../../assets/icons/ClockIcon"
import LockIcon from "../../assets/icons/LockIcon"
import ExclamationIcon from "../../assets/icons/ExclamationIcon"

export interface TagCategoryPreset {
  bg: string
  fg: string
  border: string
  icon?: ComponentType<SVGProps<SVGSVGElement>>
  defaultTooltip?: string
}

export const TAG_CATEGORIES: Record<string, TagCategoryPreset> = {
  // ── Rule-mechanic categories ──────────────────────────────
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

  // ── Module-type categories ────────────────────────────────
  effect: {
    bg: "#3b82f6",
    fg: "#ffffff",
    border: "rgba(255, 255, 255, 0.18)",
  },
  range: {
    bg: "#e67e22",
    fg: "#ffffff",
    border: "rgba(255, 255, 255, 0.2)",
  },
  special: {
    bg: "#8b5cf6",
    fg: "#ffffff",
    border: "rgba(255, 255, 255, 0.2)",
  },

  // ── Duration family ───────────────────────────────────────
  duration: {
    bg: "#0891b2",
    fg: "#ffffff",
    border: "rgba(255, 255, 255, 0.18)",
  },

  // ── Perk family ───────────────────────────────────────────
  // `perk` is the default — used by the `slot_bonus` tag category.
  perk: {
    bg: "#3b82f6",
    fg: "#ffffff",
    border: "rgba(255, 255, 255, 0.18)",
  },
  // Negative origin perks (Agotado, Paria…). Dark red — visually signals
  // "this costs you something".
  desventaja: {
    bg: "#991b1b",
    fg: "#ffffff",
    border: "rgba(255, 255, 255, 0.2)",
  },
  // Restriction-granting perks (future catalog). Dark red-brown so they
  // sit in the same family as desventajas but stay distinguishable.
  restriccion_perk: {
    bg: "#7c2d12",
    fg: "#ffffff",
    border: "rgba(255, 255, 255, 0.2)",
  },
  // Origen perks — neutral grey. They're normal perks, just not tied
  // to any astral core.
  origen: {
    bg: "#4b5563",
    fg: "#ffffff",
    border: "rgba(255, 255, 255, 0.2)",
  },
}

export const DEFAULT_TAG_PRESET: TagCategoryPreset = {
  bg: "#3b82f6",
  fg: "#ffffff",
  border: "rgba(255, 255, 255, 0.18)",
}

export function getTagPreset(category?: string | null): TagCategoryPreset {
  if (!category) return DEFAULT_TAG_PRESET
  return TAG_CATEGORIES[category] ?? DEFAULT_TAG_PRESET
}