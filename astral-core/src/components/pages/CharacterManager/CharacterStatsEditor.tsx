import "../../styles/CharacterJobsLayout.scss"
import { useCharacterStore } from "../../../manager/CharacterStore"
import { useCharacterSlotStats } from "../../../manager/useCharacterSlotStats"
import { useComputedSecondaryStats } from "../../../manager/DerivedStats"
import type { CharacterSecondaryStats, CharacterStats } from "../../../types/Types"
import { FormInput, FormSelect } from "../../ui/FormControls"
import CharacterJobsEditor from "./CharacterJobsEditor"

const PRIMARY_STATS = [
  { key: "mig_dice", tempKey: "mig_temp", label: "MIG" },
  { key: "dex_dice", tempKey: "dex_temp", label: "DEX" },
  { key: "wlp_dice", tempKey: "wlp_temp", label: "WLP" },
  { key: "int_dice", tempKey: "int_temp", label: "INT" },
  { key: "stl_dice", tempKey: "stl_temp", label: "STL" },
] as const

const MODIFIER_VALUES = [-6, -4, -2, 0, 2, 4, 6] as const

const SECONDARY_STATS = [
  { key: "hp", label: "HP", computedKey: "maxHp" },
  { key: "ep", label: "EP", computedKey: "maxEp" },
  { key: "df", label: "DF", computedKey: "df" },
  { key: "dm", label: "DM", computedKey: "dm" },
  { key: "impr", label: "IMPR", computedKey: "impr" },
  { key: "mov", label: "MOV", computedKey: "mov" },
  { key: "atk", label: "ATK", computedKey: "atk" },
  { key: "dmg", label: "DMG", computedKey: "dmg" },
] as const

export default function CharacterStatsEditor() {
  const data = useCharacterStore((state) => state.data)
  const updatePrimaryStats = useCharacterStore((state) => state.updatePrimaryStats)
  const updateSecondaryStats = useCharacterStore((state) => state.updateSecondaryStats)
  const computed = useComputedSecondaryStats()
  const slots = useCharacterSlotStats()

  if (!data || !computed || !slots) {
    return <p className="character-section-empty">Select a character to edit its stats.</p>
  }

  const updatePrimary = (field: string, value: number) => {
    void updatePrimaryStats({ [field]: value } as Partial<CharacterStats>)
  }
  const updateSecondary = (field: keyof CharacterSecondaryStats, value: number) => {
    void updateSecondaryStats({ [field]: value } as Partial<CharacterSecondaryStats>)
  }

  return (
    <div className="character-stats-editor">
      <section className="character-stats-editor-section">
        <header><h3>Primary Stats</h3><p>{""}</p></header>
        <div className="character-stats-primary-grid">
          {PRIMARY_STATS.map(({ key, tempKey, label }) => {
            const statKey = String(key).replace("_dice", "")
            const permanentBonus = data.statModifiers
              .filter((item) => item.stat === statKey && item.type === "flat")
              .reduce((sum, item) => sum + item.value, 0)
            return (
              <div className="character-stats-primary-field" key={key}>
                <label htmlFor={`character-stat-${key}`}>{label}{permanentBonus !== 0 ? ` · Permanent ${permanentBonus > 0 ? "+" : ""}${permanentBonus}` : ""}</label>
                <FormSelect id={`character-stat-${key}`} value={data.stats[key]} onChange={(event) => updatePrimary(key, Number(event.target.value))}>
                  {[6, 8, 10, 12].map((die) => <option key={die} value={die}>d{die}</option>)}
                </FormSelect>
                <span className="character-stats-modifier-caption">Modifier</span>
                <div className="character-stats-modifier-buttons" role="group" aria-label={`${label} modifier`}>
                  {MODIFIER_VALUES.map((modifier) => {
                    const tone = modifier < 0 ? "negative" : modifier > 0 ? "positive" : "zero"
                    const selected = data.stats[tempKey] === modifier
                    return (
                      <button key={modifier} type="button" className={`character-stats-modifier-button is-${tone}${selected ? " is-selected" : ""}`} aria-pressed={selected} onClick={() => updatePrimary(tempKey, modifier)}>
                        {modifier > 0 ? `+${modifier}` : modifier}
                      </button>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      </section>

      <CharacterJobsEditor />

      <section className="character-stats-editor-section">
        <header><h3>Secondary Stats</h3><p>{""}</p></header>
        <div className="character-stats-secondary-grid">
          {SECONDARY_STATS.map(({ key, label, computedKey }) => {
            const modifierKey = `${key}_temp` as keyof CharacterSecondaryStats
            const currentModifier = data.secondaryStats[modifierKey] as number
            return (
              <div className="character-stats-secondary-field" key={key}>
                <div className="character-stats-secondary-value"><span>{label}</span><strong>{computed[computedKey]}</strong></div>
                <label htmlFor={`character-secondary-${key}`}>Temporary modifier</label>
                <FormInput id={`character-secondary-${key}`} type="number" value={currentModifier} onChange={(event) => updateSecondary(modifierKey, Number(event.target.value))} />
              </div>
            )
          })}
          <div className="character-stats-secondary-field character-slot-stat">
            <div className="character-stats-secondary-value"><span>EQUIP</span><strong>{slots.equipmentUsed}/{slots.equipmentAvailable}</strong></div>
            <small>Slots used / available</small>
            <label htmlFor="character-secondary-equip">Temporary modifier</label>
            <FormInput id="character-secondary-equip" type="number" step={1} value={data.secondaryStats.equip_temp ?? 0} onChange={(event) => updateSecondary("equip_temp", Number(event.target.value))} />
          </div>
          <div className="character-stats-secondary-field character-slot-stat">
            <div className="character-stats-secondary-value"><span>JOBS</span><strong>{slots.jobsUsed}/{slots.jobsAvailable}</strong></div>
            <small>Slots used / available</small>
            <label htmlFor="character-secondary-jobs">Temporary modifier</label>
            <FormInput id="character-secondary-jobs" type="number" step={1} value={data.secondaryStats.jobs_temp ?? 0} onChange={(event) => updateSecondary("jobs_temp", Number(event.target.value))} />
          </div>
        </div>
      </section>
      <p className="character-stats-save-note">Changes are saved to this character automatically.</p>
    </div>
  )
}
