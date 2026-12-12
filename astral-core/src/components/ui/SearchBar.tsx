import "../styles/SearchBar.scss"

export interface SearchBarProps {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  className?: string
  id?: string
}

export default function SearchBar({
  value,
  onChange,
  placeholder = "Search…",
  className = "",
  id,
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
    </div>
  )
}