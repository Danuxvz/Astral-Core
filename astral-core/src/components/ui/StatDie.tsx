import type { StatKey } from "../../types/Types"
import "../styles/StatDice.scss"

interface StatDieProps {
  stat: StatKey
  size?: number
}

const LABELS: Partial<Record<StatKey, string>> = {
  mig: "MIG", dex: "DEX", wlp: "WLP", int: "INT", stl: "STL",
  hp: "HP", ep: "EP", df: "DF", dm: "DM", impr: "IMPR",
  mov: "MOV", atk: "ATK", dmg: "DMG", equip: "EQUIP",
}

export default function StatDie({ stat, size = 24 }: StatDieProps) {
  const label = LABELS[stat] ?? stat.toUpperCase()
  const renderedSize = Math.round(size * 1.08)

  return (
    <svg
      className="stat-die"
      viewBox="0 0 32 32"
      width={renderedSize}
      height={renderedSize}
      aria-label={label}
      role="img"
    >
      <rect
        x="2" y="2" width="28" height="28" rx="6"
        fill="#1f3a5f" stroke="#7aa2f7" strokeWidth="1.5"
      />
      <rect
        x="4" y="4" width="24" height="24" rx="4"
        fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="0.5"
      />
      <text
        x="16" y="20" textAnchor="middle"
        fontSize="9" fontWeight="700"
        fill="#e0e8ff" fontFamily="system-ui, sans-serif"
      >
        {label}
      </text>
    </svg>
  )
}
