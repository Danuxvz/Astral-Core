import { useEffect, useState } from "react"
import IconUploader from "../../ui/IconUploader"
import { FormInput } from "../../ui/FormControls"
import { useCharacterStore } from "../../../manager/CharacterStore"
import { useComputedSecondaryStats } from "../../../manager/DerivedStats"
import type { Character, CharacterSecondaryStats } from "../../../types/Types"
import type { LocalContent } from "../../../types/Types"

interface CharacterOverviewProps {
  character: LocalContent<Character> | null
  onCreateCharacter: () => void
  onImageChange: (imageUrl: string) => Promise<void>
  onNameSave: (name: string) => Promise<void>
  canCreateCharacter: boolean
}

const PRIMARY_STATS = [
  { key: "mig_dice", tempKey: "mig_temp", label: "MIG" },
  { key: "dex_dice", tempKey: "dex_temp", label: "DEX" },
  { key: "wlp_dice", tempKey: "wlp_temp", label: "WLP" },
  { key: "int_dice", tempKey: "int_temp", label: "INT" },
  { key: "stl_dice", tempKey: "stl_temp", label: "STL" },
] as const

// Slot-based values (EQUIP and JOBS) belong in the Stats screen, not this compact strip.
const SECONDARY_STATS = [
  { key: "df", label: "DF", computedKey: "df", baseKey: "baseDf" },
  { key: "dm", label: "DM", computedKey: "dm", baseKey: "baseDm" },
  { key: "impr", label: "IMPR", computedKey: "impr", baseKey: "baseImpr" },
  { key: "mov", label: "MOV", computedKey: "mov", baseKey: "baseMov" },
  { key: "atk", label: "ATK", computedKey: "atk", baseKey: "baseAtk" },
  { key: "dmg", label: "DMG", computedKey: "dmg", baseKey: "baseDmg" },
] as const

const modifierTone = (modifier: number) => modifier < 0 ? "is-negative" : modifier > 0 ? "is-positive" : "is-zero"
const clampPrimaryDie = (value: number) => Math.min(12, Math.max(6, value))

function ResourceBar({ label, current, maximum, baseMaximum, kind, onChange }: {
  label: string
  current: number
  maximum: number
  baseMaximum: number
  kind: "hp" | "ep"
  onChange: (value: number) => void
}) {
  const safeMaximum = Math.max(0, maximum)
  const percentage = safeMaximum > 0 ? Math.max(0, Math.min(100, (current / safeMaximum) * 100)) : 0
  const modifier = maximum - baseMaximum

  return (
    <div className={`character-resource character-resource-${kind}`}>
      <div className="character-resource-heading">
        <strong>{label}</strong>
        {modifier !== 0 && <small className={`character-resource-calculation character-stat-modifier ${modifierTone(modifier)}`}>{baseMaximum} + ({modifier})</small>}
        <span className="character-resource-current-value">
          <FormInput aria-label={`Current ${label}`} type="number" value={Number.isFinite(current) ? current : 0} onChange={(event) => onChange(Number(event.target.value))} />
          <span className="character-resource-divider">/</span>
          <strong className={modifierTone(modifier)}>{maximum}</strong>
        </span>
      </div>
      <div className="character-resource-track" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={safeMaximum} aria-valuenow={Math.max(0, Math.min(current, safeMaximum))}>
        <div className="character-resource-fill" style={{ width: `${percentage}%` }} />
      </div>
    </div>
  )
}

export default function CharacterOverview({ character, onCreateCharacter, onImageChange, onNameSave, canCreateCharacter }: CharacterOverviewProps) {
  const [nameDraft, setNameDraft] = useState(character?.name ?? "")
  useEffect(() => { setNameDraft(character?.name ?? "") }, [character?.id, character?.name])

  const data = useCharacterStore((state) => state.data)
  const updateSecondaryStats = useCharacterStore((state) => state.updateSecondaryStats)
  const computed = useComputedSecondaryStats()

  if (!character) {
    return (
      <section className="character-overview character-overview-empty">
        <div className="character-overview-empty-copy">
          <h1>No character selected</h1>
          <p>{""}</p>
          <button type="button" className="character-create-button" onClick={onCreateCharacter} disabled={!canCreateCharacter}>Create new character</button>
        </div>
      </section>
    )
  }

  const activeData = data?.character.id === character.id ? data : null
  const activeStats = activeData && computed ? computed : null

  return (
    <section className="character-overview">
      <div className="character-overview-identity">
        <div className="character-overview-portrait-column">
          <div className="character-portrait-upload">
            <IconUploader value={character.image_url ?? ""} onChange={(imageUrl) => { void onImageChange(imageUrl) }} size={160} processingPreset="portrait" />
          </div>
          <FormInput
            className="character-overview-name-input"
            type="text"
            aria-label="Character name"
            placeholder="Character name"
            autoComplete="off"
            value={nameDraft}
            onChange={(event) => setNameDraft(event.target.value)}
            onBlur={() => {
              const nextName = nameDraft.trim()
              if (nextName && nextName !== character.name) void onNameSave(nextName)
              else if (!nextName) setNameDraft(character.name || "")
            }}
            onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur() }}
          />
        </div>
      </div>

      <div className="character-overview-stats">
        {activeData && activeStats ? (
          <>
            <div className="character-resource-group">
              <ResourceBar label="HP" current={activeData.secondaryStats.current_hp} maximum={activeStats.maxHp} baseMaximum={activeStats.baseMaxHp} kind="hp" onChange={(value) => { void updateSecondaryStats({ current_hp: value } as Partial<CharacterSecondaryStats>) }} />
              <ResourceBar label="EP" current={activeData.secondaryStats.current_ep} maximum={activeStats.maxEp} baseMaximum={activeStats.baseMaxEp} kind="ep" onChange={(value) => { void updateSecondaryStats({ current_ep: value } as Partial<CharacterSecondaryStats>) }} />
            </div>

            <div className="character-primary-stats" aria-label="Primary stats">
              {PRIMARY_STATS.map(({ key, tempKey, label }) => {
                const base = activeData.stats[key]
                const statKey = String(key).replace("_dice", "")
                const permanentUpgrade = activeData.statModifiers
                  .filter((item) => item.stat === statKey && item.type === "flat" && (item.source_type === "stat_progression" || item.source_type === "stat_tree_root"))
                  .reduce((sum, item) => sum + item.value, 0)
                const otherFlatModifier = activeData.statModifiers
                  .filter((item) => item.stat === statKey && item.type === "flat" && item.source_type !== "stat_progression" && item.source_type !== "stat_tree_root")
                  .reduce((sum, item) => sum + item.value, 0)
                const temporaryModifier = activeData.stats[tempKey]
                const totalModifier = permanentUpgrade + otherFlatModifier + temporaryModifier
                const tone = modifierTone(totalModifier)
                const upgradedBase = base + permanentUpgrade
                return (
                  <div className="character-primary-stat" key={key}>
                    <strong className={`character-primary-die ${tone}`}>d{clampPrimaryDie(upgradedBase + otherFlatModifier + temporaryModifier)}</strong>
                    <span className="character-stat-label">{label}</span>
                    {(otherFlatModifier !== 0 || temporaryModifier !== 0) && (
                      <small className={`character-stat-modifier ${modifierTone(otherFlatModifier + temporaryModifier)}`}>
                        d{upgradedBase}{otherFlatModifier !== 0 ? ` + (${otherFlatModifier})` : ""}{temporaryModifier !== 0 ? ` + (${temporaryModifier})` : ""}
                      </small>
                    )}
                  </div>
                )
              })}
            </div>

            <div className="character-secondary-stats" aria-label="Secondary stats">
              {SECONDARY_STATS.map(({ key, label, computedKey, baseKey }) => {
                const currentValue = activeStats[computedKey]
                const baseValue = activeStats[baseKey]
                const modifier = currentValue - baseValue
                const tone = modifierTone(modifier)
                return (
                  <div className="character-secondary-stat" key={key}>
                    <strong className={tone}>{currentValue}</strong>
                    <span>{label}</span>
                    {modifier !== 0 && <small className={`character-stat-modifier ${tone}`}>{baseValue} + ({modifier})</small>}
                  </div>
                )
              })}
            </div>
          </>
        ) : (
          <div className="character-overview-loading">Loading character stats…</div>
        )}
      </div>
    </section>
  )
}
