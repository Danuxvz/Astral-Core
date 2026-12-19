export interface Point {
  x: number
  y: number
}

/**
 * Convert polar coordinates to SVG cartesian.
 * `angleDeg` measured clockwise from north (0° = top of circle).
 */
export function polarToCartesian(
  cx: number,
  cy: number,
  radius: number,
  angleDeg: number
): Point {
  const rad = ((angleDeg - 90) * Math.PI) / 180
  return { x: cx + radius * Math.cos(rad), y: cy + radius * Math.sin(rad) }
}

/**
 * SVG path for a pie slice (wedge from center) between two angles.
 * `startDeg` < `endDeg` (both clockwise from north).
 */
export function pieSlicePath(
  cx: number,
  cy: number,
  radius: number,
  startDeg: number,
  endDeg: number
): string {
  const start = polarToCartesian(cx, cy, radius, startDeg)
  const end = polarToCartesian(cx, cy, radius, endDeg)
  const largeArc = endDeg - startDeg > 180 ? 1 : 0
  return [
    "M", cx, cy,
    "L", start.x, start.y,
    "A", radius, radius, 0, largeArc, 1, end.x, end.y,
    "Z",
  ].join(" ")
}

/**
 * SVG path for a donut slice (annulus section).
 */
export function donutSlicePath(
  cx: number,
  cy: number,
  outerRadius: number,
  innerRadius: number,
  startDeg: number,
  endDeg: number
): string {
  const startOuter = polarToCartesian(cx, cy, outerRadius, startDeg)
  const endOuter = polarToCartesian(cx, cy, outerRadius, endDeg)
  const startInner = polarToCartesian(cx, cy, innerRadius, endDeg)
  const endInner = polarToCartesian(cx, cy, innerRadius, startDeg)
  const largeArc = endDeg - startDeg > 180 ? 1 : 0

  return [
    "M", startOuter.x, startOuter.y,
    "A", outerRadius, outerRadius, 0, largeArc, 1, endOuter.x, endOuter.y,
    "L", startInner.x, startInner.y,
    "A", innerRadius, innerRadius, 0, largeArc, 0, endInner.x, endInner.y,
    "Z",
  ].join(" ")
}