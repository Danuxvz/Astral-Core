import "../styles/TierDots.scss"

export interface TierDotsProps {
  tier: number
  max?: number
  size?: number
  className?: string
}

export default function TierDots({
  tier,
  max = 5,
  size = 8,
  className = "",
}: TierDotsProps) {
  const filled = Math.max(0, Math.min(max, tier))
  return (
    <span
      className={`tier-dots ${className}`.trim()}
      aria-label={`Tier ${filled} of ${max}`}
    >
      {Array.from({ length: max }, (_, i) => (
        <svg key={i} width={size} height={size} viewBox="0 0 10 10" aria-hidden="true">
          <circle
            cx="5"
            cy="5"
            r="3.5"
            fill={i < filled ? "currentColor" : "none"}
            stroke="currentColor"
            strokeWidth="1.2"
          />
        </svg>
      ))}
    </span>
  )
}