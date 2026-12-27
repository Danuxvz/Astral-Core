import type { ReactNode } from "react"

export interface CharacterValueStripEntry {
  label: string
  value: ReactNode
}

interface CharacterValueStripProps {
  entries: CharacterValueStripEntry[]
  ariaLabel?: string
  className?: string
}

/** Shared compact value treatment used by the Laboratory-style character HUD. */
export default function CharacterValueStrip({
  entries,
  ariaLabel,
  className = "",
}: CharacterValueStripProps) {
  return (
    <div
      className={`laboratory-currencies character-value-strip${className ? ` ${className}` : ""}`}
      aria-label={ariaLabel}
    >
      {entries.map((entry) => (
        <span key={entry.label}>
          {entry.label} <strong>{entry.value}</strong>
        </span>
      ))}
    </div>
  )
}
