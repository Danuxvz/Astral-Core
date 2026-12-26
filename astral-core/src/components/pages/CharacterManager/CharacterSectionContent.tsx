import type { CharacterSection, CharacterSectionContentProps } from "../../../types/Types"
import CharacterSummary from "./CharacterSummary"
import CharacterStatsEditor from "./CharacterStatsEditor"
import CharacterLaboratory from "./CharacterLaboratory"
import CharacterSelfCore from "./CharacterSelfCore"
import CharacterSkills from "./CharacterSkills"
import { useCharacterStore } from "../../../manager/CharacterStore"
import { FormInput } from "../../ui/FormControls"

const SECTION_INFO: Record<Exclude<CharacterSection, "summary" | "stats" | "laboratory">, { title: string; description: string }> = {
  skills: { title: "Skills", description: "" },
  "self-core": { title: "Self Core", description: "" },
  inventory: { title: "Inventory", description: "" },
}

export default function CharacterSectionContent({ section, onPublishableChange }: CharacterSectionContentProps) {
  const characterData = useCharacterStore((state) => state.data)
  const updateSecondaryStats = useCharacterStore((state) => state.updateSecondaryStats)
  if (section === "summary") {
    return (
      <section className="character-section-content">
        <div className="character-section-heading"><div><span className="character-section-eyebrow">{""}</span><h2>Summary</h2></div></div>
        <CharacterSummary onPublishableChange={onPublishableChange} />
      </section>
    )
  }

  if (section === "stats") {
    return (
      <section className="character-section-content">
        <div className="character-section-heading character-stats-page-heading">
          <div><span className="character-section-eyebrow">{""}</span><h2>Stats</h2></div>
          {characterData && (
            <div className="character-stats-currency-boxes" aria-label="Character currencies">
              {(["cg", "sp"] as const).map((currency) => (
                <label className={`character-stats-currency-box is-${currency}`} key={currency}>
                  <span>{currency.toUpperCase()}</span>
                  <FormInput
                    type="number"
                    min={0}
                    step={1}
                    aria-label={`${currency.toUpperCase()} balance`}
                    value={Number(characterData.secondaryStats[currency] ?? 0)}
                    onChange={(event) => {
                      const value = Math.max(0, Math.ceil(Number(event.target.value) || 0))
                      void updateSecondaryStats(currency === "cg" ? { cg: value } : { sp: value })
                    }}
                  />
                </label>
              ))}
            </div>
          )}
        </div>
        <CharacterStatsEditor />
      </section>
    )
  }

  if (section === "laboratory") {
    return (
      <section className="character-section-content character-section-content-laboratory">
        <CharacterLaboratory />
      </section>
    )
  }

  if (section === "skills") {
    return (
      <section className="character-section-content">
        <CharacterSkills />
      </section>
    )
  }

  if (section === "self-core") {
    return (
      <section className="character-section-content">
        <div className="character-section-heading"><div><span className="character-section-eyebrow">Character identity</span><h2>Self Core</h2></div></div>
        <CharacterSelfCore />
      </section>
    )
  }

  const info = SECTION_INFO[section]
  return (
    <section className="character-section-content">
      <div className="character-section-heading"><div><span className="character-section-eyebrow">{""}</span><h2>{info.title}</h2></div></div>
      <div className="character-section-placeholder">
        <span className="character-placeholder-mark">✦</span>
        <h3>{info.title} workspace</h3>
        <p>{info.description}</p>
        {section === "self-core" && <div className="character-placeholder-tabs"><span className="is-active">Perks</span><span>Restrictions</span></div>}
      </div>
    </section>
  )
}
