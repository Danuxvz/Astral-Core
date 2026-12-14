import type { SVGProps } from "react"

interface BatteryIconProps extends Omit<SVGProps<SVGSVGElement>, "fill"> {
  /** 0–1 fraction filled. Defaults to 1 (full). */
  fill?: number
  /** Height in px. Width scales proportionally. */
  size?: number
}

export default function BatteryIcon({
  fill = 1,
  size = 16,
  ...rest
}: BatteryIconProps) {
  const clampedFill = Math.max(0, Math.min(1, fill))
  const innerWidth = 14 * clampedFill

  return (
    <svg
      viewBox="0 0 22 12"
      width={size * (22 / 12)}
      height={size}
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      <rect
        x="0.75"
        y="0.75"
        width="18.5"
        height="10.5"
        rx="1.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <rect x="19.5" y="4" width="2" height="4" fill="currentColor" />
      {clampedFill > 0 && (
        <rect
          x="2.5"
          y="2.5"
          width={innerWidth}
          height="7"
          rx="1"
          fill="currentColor"
        />
      )}
    </svg>
  )
}