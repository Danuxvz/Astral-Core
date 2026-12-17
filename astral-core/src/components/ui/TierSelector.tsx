import "../styles/TierSelector.scss"

interface TierSelectorProps {
  value: number
  onChange: (tier: number) => void
  max?: number
}

export default function TierSelector({
  value,
  onChange,
  max = 5,
}: TierSelectorProps) {
  return (
    <div className="tier-selector" role="radiogroup" aria-label="Tier">
      {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={n === value}
          className={`tier-selector-dot${n <= value ? " is-filled" : ""}`}
          onClick={() => onChange(n)}
          title={`Tier ${n}`}
        >
          <svg width="14" height="14" viewBox="0 0 10 10">
            <circle
              cx="5"
              cy="5"
              r="3.5"
              fill={n <= value ? "currentColor" : "none"}
              stroke="currentColor"
              strokeWidth="1.2"
            />
          </svg>
        </button>
      ))}
    </div>
  )
}