import type { StatKey } from "../types/character/Stats"
import type { RangeDefenseType } from "../types/core/Module"

export const RANGE_DEFENSE_TAGS: readonly RangeDefenseType[] = ["magical_req", "physical_req", "mixed_req"]

export type RangeDefenseTag = RangeDefenseType

export const RANGE_DEFENSE_LABELS: Record<RangeDefenseTag, string> = {
  magical_req: "Magical Req.",
  physical_req: "Physical Req.",
  mixed_req: "Mixed Req.",
}

const PRIMARY_STAT_KEYS = new Set<StatKey>([
  "mig",
  "dex",
  "wlp",
  "int",
  "stl",
])

export function isRangeDefenseTag(slug: string): slug is RangeDefenseTag {
  return RANGE_DEFENSE_TAGS.includes(slug.trim().toLowerCase() as RangeDefenseTag)
}

export function getRangeDefenseTag(
  tags: readonly string[] | null | undefined
): RangeDefenseTag | "" {
  if (!tags) return ""
  const normalized = new Set(tags.map((tag) => tag.trim().toLowerCase()))
  return RANGE_DEFENSE_TAGS.find((tag) => normalized.has(tag)) ?? ""
}

export function getStatFromRequirementTag(slug: string): StatKey | null {
  const match = slug.trim().toLowerCase().match(/^([a-z]+)_req$/)
  if (!match) return null

  // The current app uses `stl` for the fifth primary stat. Accept `sty_req`
  // as an alias because older tag naming may use that spelling.
  const statSlug = match[1] === "sty" ? "stl" : match[1]
  return PRIMARY_STAT_KEYS.has(statSlug as StatKey)
    ? (statSlug as StatKey)
    : null
}

export function isStatRequirementTag(slug: string): boolean {
  return getStatFromRequirementTag(slug) !== null
}
