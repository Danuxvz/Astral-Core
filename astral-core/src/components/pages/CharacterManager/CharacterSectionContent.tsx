import { lazy, Suspense, useEffect, useState, type ReactNode } from "react"
import type { CharacterSection, CharacterSectionContentProps } from "../../../types/Types"
import CharacterEquipmentModifierSync from "./CharacterEquipmentModifierSync"
import { useCharacterStore } from "../../../manager/CharacterStore"
import { FormInput } from "../../ui/FormControls"

// Lazy-load each large section on first visit, then keep it mounted so changing
// tabs does not throw away loaded data, expanded panels, or editor state.
const CharacterSummary = lazy(() => import("./CharacterSummary"))
const CharacterSkills = lazy(() => import("./CharacterSkills"))
const CharacterStatsEditor = lazy(() => import("./CharacterStatsEditor"))
const CharacterLaboratory = lazy(() => import("./CharacterLaboratory"))
const CharacterSelfCore = lazy(() => import("./CharacterSelfCore"))
const CharacterInventory = lazy(() => import("./CharacterInventory"))

const SECTION_ORDER: CharacterSection[] = ["summary", "skills", "stats", "self-core", "inventory", "laboratory"]

export default function CharacterSectionContent({ section, onPublishableChange }: CharacterSectionContentProps) {
  const characterData = useCharacterStore((state) => state.data)
  const updateSecondaryStats = useCharacterStore((state) => state.updateSecondaryStats)
  const [visitedSections, setVisitedSections] = useState<Set<CharacterSection>>(() => new Set([section]))

  useEffect(() => {
    setVisitedSections((current) => current.has(section) ? current : new Set([...current, section]))
  }, [section])

  const renderSection = (target: CharacterSection): ReactNode => {
    if (target === "summary") return (
      <section className="character-section-content"><CharacterSummary onPublishableChange={onPublishableChange} /></section>
    )
    if (target === "skills") return (
      <section className="character-section-content character-section-content-skills"><CharacterSkills /></section>
    )
    if (target === "inventory") return (
      <section className="character-section-content character-section-content-inventory"><CharacterInventory /></section>
    )
    if (target === "stats") return (
      <section className="character-section-content">
        <div className="character-section-heading character-stats-page-heading">
          <div><span className="character-section-eyebrow">{""}</span></div>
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
    if (target === "laboratory") return (
      <section className="character-section-content character-section-content-laboratory"><CharacterLaboratory /></section>
    )
    return <section className="character-section-content"><CharacterSelfCore /></section>
  }

  return <>
    <CharacterEquipmentModifierSync />
    {SECTION_ORDER.filter((target) => target === section || visitedSections.has(target)).map((target) => (
      <div key={target} className="character-section-panel" hidden={target !== section}>
        <Suspense fallback={<div className="character-section-empty" role="status">Loading section…</div>}>
          {renderSection(target)}
        </Suspense>
      </div>
    ))}
  </>
}
