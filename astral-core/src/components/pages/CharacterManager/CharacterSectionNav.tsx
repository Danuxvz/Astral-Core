import type { CharacterSection } from "./types"

interface CharacterSectionNavProps {
  activeSection: CharacterSection
  onSelect: (section: CharacterSection) => void
}

const SECTIONS: { id: CharacterSection; label: string }[] = [
  { id: "summary", label: "Summary" },
  { id: "stats", label: "Stats" },
  { id: "skills", label: "Skills" },
  { id: "self-core", label: "Self Core" },
  { id: "inventory", label: "Inventory" },
  { id: "laboratory", label: "Laboratory" },
]

export default function CharacterSectionNav({ activeSection, onSelect }: CharacterSectionNavProps) {
  return (
    <nav className="character-section-nav" aria-label="Character sections">
      {SECTIONS.map((section) => (
        <button
          key={section.id}
          type="button"
          className={activeSection === section.id ? "is-active" : ""}
          aria-current={activeSection === section.id ? "page" : undefined}
          onClick={() => onSelect(section.id)}
        >
          {section.label}
        </button>
      ))}
    </nav>
  )
}
