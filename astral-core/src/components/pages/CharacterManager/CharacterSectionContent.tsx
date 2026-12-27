import type { ReactNode } from "react"
import type { CharacterSectionContentProps } from "../../../types/Types"
import CharacterSummary from "./CharacterSummary"
import CharacterSkills from "./CharacterSkills"
import CharacterItemSkills from "./CharacterItemSkills"
import CharacterEquipmentModifierSync from "./CharacterEquipmentModifierSync"
import CharacterStatsEditor from "./CharacterStatsEditor"
import CharacterLaboratory from "./CharacterLaboratory"
import CharacterSelfCore from "./CharacterSelfCore"
import CharacterInventory from "./CharacterInventory"
import { useCharacterStore } from "../../../manager/CharacterStore"
import { FormInput } from "../../ui/FormControls"

export default function CharacterSectionContent({ section, onPublishableChange }: CharacterSectionContentProps) {
  const characterData = useCharacterStore((state) => state.data)
  const updateSecondaryStats = useCharacterStore((state) => state.updateSecondaryStats)

  let content: ReactNode = null

  if (section === "summary") content = (
    <section className="character-section-content">
      <div className="character-section-heading"><div><span className="character-section-eyebrow">{""}</span><h2>Summary</h2></div></div>
      <CharacterSummary onPublishableChange={onPublishableChange} />
    </section>
  )
  else if (section === "skills") content = (
    <section className="character-section-content character-section-content-skills">
      <CharacterSkills />
      <CharacterItemSkills />
    </section>
  )
  else if (section === "inventory") content = <section className="character-section-content character-section-content-inventory"><CharacterInventory /></section>
  else if (section === "stats") content = (
    <section className="character-section-content">
      <div className="character-section-heading character-stats-page-heading">
        <div><span className="character-section-eyebrow">{""}</span><h2>Stats</h2></div>
        {characterData && <div className="character-stats-currency-boxes" aria-label="Character currencies">
          {(["cg", "sp"] as const).map((currency) => <label className={`character-stats-currency-box is-${currency}`} key={currency}>
            <span>{currency.toUpperCase()}</span>
            <FormInput type="number" min={0} step={1} aria-label={`${currency.toUpperCase()} balance`} value={Number(characterData.secondaryStats[currency] ?? 0)} onChange={(event) => {
              const value = Math.max(0, Math.ceil(Number(event.target.value) || 0))
              void updateSecondaryStats(currency === "cg" ? { cg: value } : { sp: value })
            }} />
          </label>)}
        </div>}
      </div>
      <CharacterStatsEditor />
    </section>
  )
  else if (section === "laboratory") content = <section className="character-section-content character-section-content-laboratory"><CharacterLaboratory /></section>
  else if (section === "self-core") content = (
    <section className="character-section-content"><div className="character-section-heading"><div><span className="character-section-eyebrow">Character identity</span><h2>Self Core</h2></div></div><CharacterSelfCore /></section>
  )
  return <><CharacterEquipmentModifierSync />{content}</>
}
