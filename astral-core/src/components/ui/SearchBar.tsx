import type { ReactNode } from "react"
import "../styles/SearchBar.scss"

export interface SearchBarProps {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  className?: string
  id?: string
  /** Optional node rendered next to the input (e.g. sort toggle). */
  trailing?: ReactNode
}

export default function SearchBar({
  value,
  onChange,
  placeholder = "Search…",
  className = "",
  id,
  trailing,
}: SearchBarProps) {
  return (
    <div className={`search-bar ${className}`.trim()}>
      <input
        id={id}
        type="search"
        className="search-bar-input"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
      />
      {trailing}
    </div>
  )
}