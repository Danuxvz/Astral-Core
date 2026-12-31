export const BASE_ORIGIN_POINTS = 1
export const MAX_DISADVANTAGE_POINTS = 4
export const MAX_ORIGIN_POINTS = BASE_ORIGIN_POINTS + MAX_DISADVANTAGE_POINTS

export function getDisadvantagePoints(tiers: number[]): number {
  return tiers.reduce((total, tier) => total + Math.max(0, Number(tier) || 0), 0)
}

export function getAvailableOriginPoints(tiers: number[]): number {
  return BASE_ORIGIN_POINTS + Math.min(MAX_DISADVANTAGE_POINTS, getDisadvantagePoints(tiers))
}
