import type { CharacterSection } from "./types"
import CharacterSummary from "./CharacterSummary"
import CharacterStatsEditor from "./CharacterStatsEditor"

const SECTION_INFO: Record<Exclude<CharacterSection, "summary" | "stats">, { title: string; description: string }> = {
  skills: { title: "Skills", description: "" },
  "self-core": { title: "Self Core", description: "" },
  inventory: { title: "Inventory", description: "" },
  laboratory: { title: "Laboratory", description: "" },
}

interface CharacterSectionContentProps {
  section: CharacterSection
  onPublishableChange: (publishable: boolean) => Promise<void>
}

export default function CharacterSectionContent({
  section,
  onPublishableChange,
}: CharacterSectionContentProps) {
  if (section === "summary") {
    return (
      <section className="character-section-content">
        <div className="character-section-heading">
          <div>
            <span className="character-section-eyebrow">{""}</span>
            <h2>Summary</h2>
          </div>
        </div>
        <CharacterSummary onPublishableChange={onPublishableChange} />
      </section>
    )
  }

  if (section === "stats") {
    return (
      <section className="character-section-content">
        <div className="character-section-heading">
          <div>
            <span className="character-section-eyebrow">{""}</span>
            <h2>Stats</h2>
          </div>
        </div>
        <CharacterStatsEditor />
      </section>
    )
  }

  const info = SECTION_INFO[section]
  return (
    <section className="character-section-content">
      <div className="character-section-heading">
        <div>
          <span className="character-section-eyebrow">{""}</span>
          <h2>{info.title}</h2>
        </div>
      </div>
      <div className="character-section-placeholder">
        <span className="character-placeholder-mark">✦</span>
        <h3>{info.title} workspace</h3>
        <p>{info.description}</p>
        {section === "self-core" && <div className="character-placeholder-tabs"><span className="is-active">Perks</span><span>Restrictions</span></div>}
      </div>
    </section>
  )
}
