import { useCharacterStore } from "../../../manager/CharacterStore"
import { useComputedSecondaryStats } from "../../../manager/DerivedStats"
import type { CharacterSecondaryStats, CharacterStats } from "../../../types/Types"

const PRIMARY_STATS = [
  { key: "mig_dice", tempKey: "mig_temp", label: "MIG" },
  { key: "dex_dice", tempKey: "dex_temp", label: "DEX" },
  { key: "wlp_dice", tempKey: "wlp_temp", label: "WLP" },
  { key: "int_dice", tempKey: "int_temp", label: "INT" },
  { key: "stl_dice", tempKey: "stl_temp", label: "STL" },
] as const

const SECONDARY_STATS = [
  { key: "hp", label: "HP", computedKey: "maxHp" },
  { key: "ep", label: "EP", computedKey: "maxEp" },
  { key: "df", label: "DF", computedKey: "df" },
  { key: "dm", label: "DM", computedKey: "dm" },
  { key: "impr", label: "IMPR", computedKey: "impr" },
  { key: "mov", label: "MOV", computedKey: "mov" },
  { key: "atk", label: "ATK", computedKey: "atk" },
  { key: "dmg", label: "DMG", computedKey: "dmg" },
  { key: "equip", label: "EQUIP", computedKey: "equip" },
] as const

export default function CharacterStatsEditor() {
  const data = useCharacterStore((state) => state.data)
  const updatePrimaryStats = useCharacterStore((state) => state.updatePrimaryStats)
  const updateSecondaryStats = useCharacterStore((state) => state.updateSecondaryStats)
  const computed = useComputedSecondaryStats()

  if (!data || !computed) {
    return <p className="character-section-empty">Select a character to edit its stats.</p>
  }

  const updatePrimary = (field: string, value: number) => {
    void updatePrimaryStats({ [field]: value } as Partial<CharacterStats>)
  }

  const updateSecondary = (field: string, value: number) => {
    void updateSecondaryStats({ [field]: value } as Partial<CharacterSecondaryStats>)
  }

  return (
    <div className="character-stats-editor">
      <section className="character-stats-editor-section">
        <header><h3>Primary Stats</h3><p>Choose the die for each attribute and adjust its temporary modifier.</p></header>
        <div className="character-stats-primary-grid">
          {PRIMARY_STATS.map(({ key, tempKey, label }) => (
            <div className="character-stats-primary-field" key={key}>
              <label htmlFor={`character-stat-${key}`}>{label}</label>
              <select
                id={`character-stat-${key}`}
                value={data.stats[key]}
                onChange={(event) => updatePrimary(key, Number(event.target.value))}
              >
                {[6, 8, 10, 12].map((die) => <option key={die} value={die}>d{die}</option>)}
              </select>
              <label className="character-stats-field-caption" htmlFor={`character-stat-${tempKey}`}>Temporary modifier</label>
              <input
                id={`character-stat-${tempKey}`}
                type="number"
                value={data.stats[tempKey]}
                onChange={(event) => updatePrimary(tempKey, Number(event.target.value))}
              />
            </div>
          ))}
        </div>
      </section>

      <section className="character-stats-editor-section">
        <header><h3>Secondary Stats</h3><p>Values are calculated from primary stats and permanent modifiers. Temporary modifiers are editable here.</p></header>
        <div className="character-stats-secondary-grid">
          {SECONDARY_STATS.map(({ key, label, computedKey }) => {
            const modifierKey = `${key}_temp`
            const currentModifier = data.secondaryStats[modifierKey as keyof CharacterSecondaryStats] as number
            return (
              <div className="character-stats-secondary-field" key={key}>
                <div className="character-stats-secondary-value"><span>{label}</span><strong>{computed[computedKey]}</strong></div>
                <label htmlFor={`character-secondary-${key}`}>Temporary modifier</label>
                <input
                  id={`character-secondary-${key}`}
                  type="number"
                  value={currentModifier}
                  onChange={(event) => updateSecondary(modifierKey, Number(event.target.value))}
                />
              </div>
            )
          })}
        </div>
      </section>

      <section className="character-stats-editor-section">
        <header><h3>Current Resources</h3><p>Track current HP and EP independently of their calculated maximums.</p></header>
        <div className="character-stats-resource-grid">
          <label className="character-stats-resource-field" htmlFor="character-current-hp">
            <span>Current HP <strong>{computed.currentHp} / {computed.maxHp}</strong></span>
            <input
              id="character-current-hp"
              type="number"
              min={0}
              max={Math.max(0, computed.maxHp)}
              value={data.secondaryStats.current_hp}
              onChange={(event) => updateSecondary("current_hp", Number(event.target.value))}
            />
          </label>
          <label className="character-stats-resource-field" htmlFor="character-current-ep">
            <span>Current EP <strong>{computed.currentEp} / {computed.maxEp}</strong></span>
            <input
              id="character-current-ep"
              type="number"
              min={0}
              max={Math.max(0, computed.maxEp)}
              value={data.secondaryStats.current_ep}
              onChange={(event) => updateSecondary("current_ep", Number(event.target.value))}
            />
          </label>
        </div>
      </section>
      <p className="character-stats-save-note">Changes are saved to this character automatically.</p>
    </div>
  )
}
