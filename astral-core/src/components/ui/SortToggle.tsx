import type { SortOption } from "../../types/Types"
import "../styles/SortToggle.scss"

interface SortToggleProps<T, C = undefined> {
  modes: SortOption<T, C>[]
  currentKey: string
  onChange: (key: string) => void
}

export default function SortToggle<T, C = undefined>({
  modes,
  currentKey,
  onChange,
}: SortToggleProps<T, C>) {
  if (modes.length < 2) return null

  const currentIdx = modes.findIndex((m) => m.key === currentKey)
  const current = modes[currentIdx] || modes[0]
  const next = modes[(currentIdx + 1) % modes.length]

  return (
    <button
      type="button"
      className="sort-toggle"
      onClick={() => onChange(next.key)}
      title={`Ordenar por ${next.label}`}
    >
      <span className="sort-toggle-icon">⇅</span>
      <span>{current.label}</span>
    </button>
  )
}