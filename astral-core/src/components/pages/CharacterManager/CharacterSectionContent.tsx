import type { CharacterSection } from "./types"
import CharacterSummary from "./CharacterSummary"
import CharacterStatsEditor from "./CharacterStatsEditor"

const SECTION_INFO: Record<Exclude<CharacterSection, "summary" | "stats">, { title: string; description: string }> = {
  skills: { title: "Skills", description: "Learned skills will appear here as editable cards. The summary currently displays your learned skills." },
  "self-core": { title: "Self Core", description: "Manage learned modules, perks, and restrictions for this character." },
  inventory: { title: "Inventory", description: "Your character inventory will be built here in a later step." },
  laboratory: { title: "Laboratory", description: "The Laboratory will eventually provide access to the content catalog and character progression options." },
}

export default function CharacterSectionContent({ section }: { section: CharacterSection }) {
  if (section === "summary") {
    return (
      <section className="character-section-content">
        <div className="character-section-heading">
          <div>
            <span className="character-section-eyebrow">Character sheet</span>
            <h2>Summary</h2>
          </div>
          <button type="button" className="character-secondary-action" onClick={() => window.print()}>Print summary</button>
        </div>
        <CharacterSummary />
      </section>
    )
  }

  if (section === "stats") {
    return (
      <section className="character-section-content">
        <div className="character-section-heading">
          <div>
            <span className="character-section-eyebrow">Character sheet</span>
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
          <span className="character-section-eyebrow">Character sheet</span>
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
