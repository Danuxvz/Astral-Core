import { useEffect, useState } from "react"
import type { Module } from "../../types/Types"
import { fetchPublishedInvocationNpc, type PublishedCharacterSummary } from "../../services/CharacterPublishingService"
import { buildNpcSecondaryDisplay, fetchNpcSecondaryStatValues, type NpcSecondaryDisplay } from "../../services/NpcSecondaryStatService"
import { useComputedSecondaryStats } from "../../manager/DerivedStats"
import type { GridSlot } from "./SlotGrid"
import SlotGrid from "./SlotGrid"
import RichText from "./RichText"
import StatDie from "./StatDie"
import "../styles/InvocationNpcSummary.scss"

interface InvocationNpcSummaryProps {
  npcId: string
  /** Inherit only the two primary stats used by the containing skill. */
  inheritStats?: boolean
  inheritSkills?: boolean
  skillStats?: string[]
  /** Title and modules inside the invocation range, excluding that range module and earlier slots. */
  skillTitle?: string
  skillModules?: Module[]
}

const PRIMARY_STATS = [
  { label: "MIG", statKey: "mig", npcKey: "mig_dice", computedKey: "migDice" },
  { label: "DEX", statKey: "dex", npcKey: "dex_dice", computedKey: "dexDice" },
  { label: "WLP", statKey: "wlp", npcKey: "wlp_dice", computedKey: "wlpDice" },
  { label: "INT", statKey: "int", npcKey: "int_dice", computedKey: "intDice" },
  { label: "STL", statKey: "stl", npcKey: "stl_dice", computedKey: "stlDice" },
] as const

function formatNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 100) / 100)
}

function parseNumericModifier(value: string): number | null {
  const normalized = value.trim().replace(/−/g, "-")
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized)) return null
  const parsed = Number(normalized)
  return Number.isFinite(parsed) ? parsed : null
}

function getCharacterSecondaryBase(label: string, stats: ReturnType<typeof useComputedSecondaryStats>): number | null {
  if (!stats) return null
  const values: Record<string, number> = {
    HP: stats.maxHp,
    EP: stats.maxEp,
    DF: stats.df,
    DM: stats.dm,
    IMPR: stats.impr,
    MOV: stats.mov,
    ATK: stats.atk,
    DMG: stats.dmg,
    EQUIP: stats.equip,
    JOBS: stats.jobs,
  }
  const value = values[label.trim().toUpperCase()]
  return Number.isFinite(value) ? value : null
}

function resolveSecondaryValue(
  label: string,
  rawValue: string,
  inherited: boolean,
  characterStats: ReturnType<typeof useComputedSecondaryStats>,
): string {
  if (!inherited) return rawValue
  const base = getCharacterSecondaryBase(label, characterStats)
  const modifierText = rawValue.trim()
  if (base === null) {
    return `Character ${label.toUpperCase()}${modifierText ? ` + (${modifierText})` : ""}`
  }
  if (!modifierText) return formatNumber(base)
  const modifier = parseNumericModifier(modifierText)
  return modifier === null
    ? `${formatNumber(base)} + (${modifierText})`
    : formatNumber(base + modifier)
}

export default function InvocationNpcSummary({
  npcId,
  inheritStats = false,
  inheritSkills = false,
  skillStats = [],
  skillTitle,
  skillModules,
}: InvocationNpcSummaryProps) {
  const characterStats = useComputedSecondaryStats()
  const [npc, setNpc] = useState<PublishedCharacterSummary | null>(null)
  const [secondaryDisplay, setSecondaryDisplay] = useState<NpcSecondaryDisplay | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  useEffect(() => {
    let cancelled = false
    setNpc(null)
    setSecondaryDisplay(null)
    setLoading(true)
    setError(false)
    void fetchPublishedInvocationNpc(npcId).then(async (result) => {
      if (cancelled) return
      setNpc(result)
      setError(!result)
      if (result) {
        try {
          const values = await fetchNpcSecondaryStatValues(npcId)
          if (!cancelled) setSecondaryDisplay(buildNpcSecondaryDisplay(result, values))
        } catch (secondaryError) {
          console.warn("Could not load Invocation NPC secondary stat text", secondaryError)
        }
      }
    }).catch((reason) => {
      console.error("Could not load linked Invocation NPC", reason)
      if (!cancelled) setError(true)
    }).finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [npcId])

  if (loading) return <div className="invocation-npc-summary is-loading">Loading...</div>
  if (error || !npc) return <div className="invocation-npc-summary is-unavailable">NPC could not be loaded.</div>

  const hasContainingSkill = Boolean(skillTitle?.trim()) && skillModules !== undefined
  const containingSkillSlots: GridSlot[] = (skillModules ?? []).map((module, position) => ({
    id: `invocation-skill-${npcId}-${position}`,
    skill_id: `invocation-skill-${npcId}`,
    module_id: module.id,
    position,
    sp_cost: module.tier,
    catalog_id: module.source_catalog_id ?? module.origin_catalog_id ?? null,
    module,
  }))
  const inheritedPrimary = new Set(skillStats.map((stat) => stat.trim().toUpperCase()))
  const npcSkillDetails = inheritSkills && hasContainingSkill ? [] : npc.skillDetails
  const displayedSecondary = (secondaryDisplay?.secondary ?? npc.secondary.map((stat) => ({
    ...stat,
    value: Number.isFinite(stat.value) ? String(stat.value) : "",
    inherited: Boolean(stat.inherited),
  }))).filter((stat) => String(stat.value ?? "").trim().length > 0)

  return (
    <section className="invocation-npc-summary">
      <header className="invocation-npc-summary-header">
        {npc.image_url && <img src={npc.image_url} alt="" loading="lazy" />}
        <div><span>{npc.name}</span>{npc.description && <div className="invocation-npc-summary-description"><RichText text={npc.description} /></div>}</div>
      </header>

      <section className="invocation-npc-stat-section" aria-label="Invocation primary stats">
        <div className="invocation-npc-summary-stats">
          {PRIMARY_STATS.map((stat) => {
            const inherited = inheritStats && inheritedPrimary.has(stat.label)
            const characterValue = characterStats?.[stat.computedKey]
            const hasCharacterValue = inherited && typeof characterValue === "number" && Number.isFinite(characterValue)
            const die = hasCharacterValue ? characterValue : npc.primary[stat.npcKey]
            const inheritedLabel = hasCharacterValue ? " · Character" : inherited ? " · Inherited" : ""
            const title = hasCharacterValue
              ? `Uses the character's ${stat.label} die when this invocation is used.`
              : inherited
                ? `Inherits the character's ${stat.label} die when an active character sheet is available.`
                : undefined
            return <div className={inherited ? "is-inherited" : ""} key={stat.label} title={title}>
              <div className="invocation-npc-primary-die"><StatDie stat={stat.statKey} size={18} /><strong>d{die}</strong></div>
              <span>{stat.label}{inheritedLabel}</span>
            </div>
          })}
        </div>
      </section>

      {displayedSecondary.length > 0 && <section className="invocation-npc-stat-section" aria-label="Invocation secondary stats">
        <div className="invocation-npc-secondary">
          {displayedSecondary.map((stat) => {
            const value = resolveSecondaryValue(stat.label, String(stat.value), Boolean(stat.inherited), characterStats)
            return <span className={stat.inherited ? "is-inherited" : ""} key={stat.id} title={stat.inherited ? "Character stat plus this NPC's modifier." : undefined}>
              <strong>{stat.label}</strong><b>{value}</b>{stat.inherited && <small>Inherited</small>}
            </span>
          })}
        </div>
      </section>}

      {(npcSkillDetails.length > 0 || hasContainingSkill) && <section className="invocation-npc-skill-section">
        <h4>Skills</h4>
        <div className="invocation-npc-skill-grid">
          {npcSkillDetails.map((skill, index) => <article className="invocation-npc-skill" key={`${skill.id}:${index}`}>
            <strong>{skill.name}</strong>
            <SlotGrid slots={skill.modules as GridSlot[]} mode="view" flat iconSize={20} />
          </article>)}
          {hasContainingSkill && <article className="invocation-npc-skill invocation-npc-skill--containing">
            <strong>{skillTitle}</strong>
            <SlotGrid slots={containingSkillSlots} mode="view" flat iconSize={20} />
          </article>}
        </div>
      </section>}

      {npc.perks.length > 0 && <div className="invocation-npc-detail-row"><strong>Perks</strong><span>{npc.perks.join(" · ")}</span></div>}
      {npc.equipment.length > 0 && <div className="invocation-npc-detail-row"><strong>Items</strong><span>{npc.equipment.join(" · ")}</span></div>}
    </section>
  )
}
