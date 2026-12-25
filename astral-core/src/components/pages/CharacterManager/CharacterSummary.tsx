import { useEffect, useMemo, useState } from "react"
import { fetchItems, fetchUserItems } from "../../../services/ItemService"
import { fetchAstralCores } from "../../../services/AstralCoreService"
import { fetchModules, fetchUserModules } from "../../../services/ModuleService"
import { fetchPerks, fetchUserPerks } from "../../../services/PerkService"
import { fetchAllSkillsFull, fetchUserSkillsFull } from "../../../services/SkillService"
import { fetchSkillRestrictionDefs } from "../../../services/SkillRestrictionService"
import { useCharacterStore } from "../../../manager/CharacterStore"
import { useComputedSecondaryStats } from "../../../manager/DerivedStats"
import type { AstralCore, Item, Module, Perk, SkillRestrictionDef, SkillWithModules } from "../../../types/Types"

const PRIMARY_STATS = [
  { key: "mig_dice", tempKey: "mig_temp", label: "MIG" },
  { key: "dex_dice", tempKey: "dex_temp", label: "DEX" },
  { key: "wlp_dice", tempKey: "wlp_temp", label: "WLP" },
  { key: "int_dice", tempKey: "int_temp", label: "INT" },
  { key: "stl_dice", tempKey: "stl_temp", label: "STL" },
] as const

const SECONDARY_STATS = [
  { key: "df", label: "DF" },
  { key: "dm", label: "DM" },
  { key: "impr", label: "IMPR" },
  { key: "mov", label: "MOV" },
  { key: "atk", label: "ATK" },
  { key: "dmg", label: "DMG" },
  { key: "equip", label: "EQUIP" },
  { key: "jobs", label: "JOBS" },
] as const

const clampPrimaryDie = (value: number) => Math.min(12, Math.max(6, value))
const modifierTone = (modifier: number) =>
  modifier < 0 ? "is-negative" : modifier > 0 ? "is-positive" : "is-zero"

interface CatalogReferences {
  skills: SkillWithModules[]
  modules: Module[]
  perks: Perk[]
  astralCores: AstralCore[]
  items: Item[]
  restrictions: SkillRestrictionDef[]
}

const EMPTY_REFERENCES: CatalogReferences = {
  skills: [],
  modules: [],
  perks: [],
  astralCores: [],
  items: [],
  restrictions: [],
}

function ResourceBar({ label, current, maximum, kind }: {
  label: string
  current: number
  maximum: number
  kind: "hp" | "ep"
}) {
  const safeMaximum = Math.max(0, maximum)
  const percentage = safeMaximum > 0
    ? Math.max(0, Math.min(100, (current / safeMaximum) * 100))
    : 0

  return (
    <div className={`character-summary-resource character-summary-resource-${kind}`}>
      <div className="character-summary-resource-heading">
        <strong>{label}</strong>
        <span>{current} <span>/</span> {maximum}</span>
      </div>
      <div className="character-summary-resource-track" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={safeMaximum} aria-valuenow={Math.max(0, Math.min(current, safeMaximum))}>
        <div className="character-summary-resource-fill" style={{ width: `${percentage}%` }} />
      </div>
    </div>
  )
}

interface CharacterSummaryProps {
  onPublishableChange: (publishable: boolean) => Promise<void>
}

export default function CharacterSummary({ onPublishableChange }: CharacterSummaryProps) {
  const data = useCharacterStore((state) => state.data)
  const computed = useComputedSecondaryStats()
  const [references, setReferences] = useState<CatalogReferences>(EMPTY_REFERENCES)
  const [referencesLoaded, setReferencesLoaded] = useState(false)

  const ownerId = data?.character.created_by ?? null

  useEffect(() => {
    let cancelled = false

    async function loadReferences() {
      const results = await Promise.allSettled([
        fetchAllSkillsFull(),
        fetchModules(),
        fetchPerks(),
        fetchAstralCores(),
        fetchItems(),
        ownerId ? fetchUserSkillsFull(ownerId) : Promise.resolve([]),
        ownerId ? fetchUserModules(ownerId) : Promise.resolve([]),
        ownerId ? fetchUserPerks(ownerId) : Promise.resolve([]),
        ownerId ? fetchUserItems(ownerId) : Promise.resolve([]),
        fetchSkillRestrictionDefs(),
      ])
      if (cancelled) return

      const value = <T,>(index: number): T[] => {
        const result = results[index]
        return result.status === "fulfilled" ? result.value as T[] : []
      }
      const mergeById = <T extends { id: string }>(publicRows: T[], ownedRows: T[]) =>
        [...new Map([...publicRows, ...ownedRows].map((row) => [row.id, row])).values()]

      const ownedPerks = value<Perk>(7)
      const ownedRestrictionDefs: SkillRestrictionDef[] = ownedPerks
        .filter((perk) => perk.perk_type === "Restricción")
        .map((perk) => ({
          id: perk.id,
          created_by: perk.created_by,
          creator_tag: perk.creator_tag,
          name: perk.name,
          description: perk.description,
          slots_bonus: perk.slots_bonus ?? 0,
          ep_cost: 0,
          no_passive: false,
        }))

      setReferences({
        skills: mergeById(value<SkillWithModules>(0), value<SkillWithModules>(5)),
        modules: mergeById(value<Module>(1), value<Module>(6)),
        perks: mergeById(value<Perk>(2), ownedPerks),
        astralCores: value<AstralCore>(3),
        items: mergeById(value<Item>(4), value<Item>(8)),
        restrictions: mergeById(value<SkillRestrictionDef>(9), ownedRestrictionDefs),
      })
      setReferencesLoaded(true)
    }

    setReferencesLoaded(false)
    void loadReferences()
    return () => { cancelled = true }
  }, [ownerId])

  const lookups = useMemo(() => {
    const skillById = new Map(references.skills.map((skill) => [skill.id, skill]))
    const moduleById = new Map(references.modules.map((module) => [module.id, module]))
    const perkById = new Map(references.perks.map((perk) => [perk.id, perk]))
    const coreById = new Map(references.astralCores.map((core) => [core.id, core]))
    const itemById = new Map(references.items.map((item) => [item.id, item]))
    const restrictionById = new Map(references.restrictions.map((restriction) => [restriction.id, restriction]))
    return { skillById, moduleById, perkById, coreById, itemById, restrictionById }
  }, [references])

  const perkGroups = useMemo(() => {
    const groups = new Map<string, { coreId: string; coreName: string; perks: Perk[] }>()
    for (const learned of data?.perks ?? []) {
      const perk = lookups.perkById.get(learned.perk_id)
      if (!perk || perk.perk_type === "Restricción") continue
      const coreId = perk.astral_core_id ?? "origin"
      const coreName = coreId === "origin"
        ? "Origin"
        : lookups.coreById.get(coreId)?.name ?? "Other"
      const current = groups.get(coreId) ?? { coreId, coreName, perks: [] }
      current.perks.push(perk)
      groups.set(coreId, current)
    }
    return [...groups.values()].sort((a, b) => a.coreName.localeCompare(b.coreName))
  }, [data?.perks, lookups.coreById, lookups.perkById])

  const equippedItems = useMemo(() => (data?.items ?? [])
    .filter((entry) => entry.equipped)
    .map((entry) => lookups.itemById.get(entry.item_id))
    .filter((item): item is Item => item?.item_type === "equipment"),
  [data?.items, lookups.itemById])

  if (!data || !computed) {
    return <p className="character-section-empty">Select a character to see its summary.</p>
  }

  return (
    <div className="character-summary-sheet">
      <section className="character-summary-block character-summary-stats">
        <div className="character-summary-block-heading"><h3>Stats</h3></div>
        <div className="character-summary-resource-grid">
          <ResourceBar label="HP" current={computed.currentHp} maximum={computed.maxHp} kind="hp" />
          <ResourceBar label="EP" current={computed.currentEp} maximum={computed.maxEp} kind="ep" />
        </div>
        <div className="character-summary-primary-grid" aria-label="Primary stats">
          {PRIMARY_STATS.map(({ key, tempKey, label }) => {
            const modifier = data.stats[tempKey]
            return (
              <div className="character-summary-primary-stat" key={key}>
                <strong className={modifierTone(modifier)}>d{clampPrimaryDie(data.stats[key] + modifier)}</strong>
                <span>{label}</span>
                {modifier !== 0 && (
                  <small className={`character-stat-modifier ${modifierTone(modifier)}`}>
                    d{data.stats[key]} + ({modifier})
                  </small>
                )}
              </div>
            )
          })}
        </div>
        <div className="character-summary-secondary-grid" aria-label="Secondary stats">
          {SECONDARY_STATS.map(({ key, label }) => (
            <div className="character-summary-secondary-stat" key={key}>
              <strong>{computed[key]}</strong>
              <span>{label}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="character-summary-block">
        <div className="character-summary-block-heading"><h3>Perks by Astral Core</h3></div>
        {perkGroups.length === 0 ? (
          <p className="character-summary-empty">No perks learned yet.</p>
        ) : (
          <div className="character-summary-perk-groups">
            {perkGroups.map((group) => (
              <div className="character-summary-perk-group" key={group.coreId}>
                <h4>{group.coreName}</h4>
                <div className="character-summary-perk-list">
                  {group.perks.map((perk) => (
                    <div className="character-summary-perk" key={perk.id}>
                      {perk.icon && <span className="character-summary-perk-icon">{perk.icon}</span>}
                      <span>{perk.name}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="character-summary-block">
        <div className="character-summary-block-heading"><h3>Equipment</h3></div>
        {equippedItems.length === 0 ? (
          <p className="character-summary-empty">No equipment equipped.</p>
        ) : (
          <div className="character-summary-equipment-grid">
            {equippedItems.map((item) => (
              <article className="character-summary-equipment-card" key={item.id}>
                {item.icon && <span className="character-summary-equipment-icon">{item.icon}</span>}
                <div>
                  <strong>{item.name}</strong>
                  {item.description && <p>{item.description}</p>}
                  {(item.passive_effects_data ?? []).length > 0 && (
                    <ul className="character-summary-equipment-effects">
                      {item.passive_effects_data?.map((effect) => (
                        <li key={effect.id}><strong>{effect.title}</strong>: {effect.description}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="character-summary-block">
        <div className="character-summary-block-heading"><h3>Skills</h3></div>
        {data.skills.length === 0 ? (
          <p className="character-summary-empty">No skills learned yet.</p>
        ) : (
          <div className="character-summary-skill-grid">
            {data.skills.map((characterSkill) => {
              const skill = lookups.skillById.get(characterSkill.base_skill_id)
              const formatSkillStat = (stat: string) => {
                const primaryDice: Record<string, { die: number; temp: number }> = {
                  mig: { die: data.stats.mig_dice, temp: data.stats.mig_temp },
                  dex: { die: data.stats.dex_dice, temp: data.stats.dex_temp },
                  wlp: { die: data.stats.wlp_dice, temp: data.stats.wlp_temp },
                  int: { die: data.stats.int_dice, temp: data.stats.int_temp },
                  stl: { die: data.stats.stl_dice, temp: data.stats.stl_temp },
                }
                const primary = primaryDice[stat]
                if (primary) {
                  return `${stat.toUpperCase()} (d${clampPrimaryDie(primary.die + primary.temp)})`
                }
                const secondaryValues: Record<string, number> = {
                  hp: computed.maxHp,
                  ep: computed.maxEp,
                  df: computed.df,
                  dm: computed.dm,
                  impr: computed.impr,
                  mov: computed.mov,
                  atk: computed.atk,
                  dmg: computed.dmg,
                  equip: computed.equip,
                  jobs: computed.jobs,
                }
                return `${stat.toUpperCase()} (${secondaryValues[stat] ?? 0})`
              }
              const moduleLinks = data.skillModules
                .filter((link) => link.character_skill_id === characterSkill.id)
                .sort((a, b) => a.position - b.position)
              return (
                <article className="character-summary-skill-card" key={characterSkill.id}>
                  <header>
                    <h4>{characterSkill.name_override?.trim() || skill?.name || "Unavailable skill"}</h4>
                    {skill && <span>{skill.epCost} EP · {skill.spCost} SP</span>}
                  </header>
                  {skill ? (
                    <>
                      <div className="character-summary-skill-stats">{formatSkillStat(skill.stat_a)} + {formatSkillStat(skill.stat_b)} + ATK {computed.atk}</div>
                      <p>{skill.description}</p>
                    </>
                  ) : (
                    <p className="character-summary-muted">The source skill is not available in the local catalog.</p>
                  )}
                  {moduleLinks.length > 0 && (
                    <div className="character-summary-skill-modules" aria-label="Skill modules">
                      {moduleLinks.map((link) => {
                        const module = lookups.moduleById.get(link.module_id)
                        return (
                          <span className="character-summary-module-chip" key={link.id} title={module?.name ?? "Unavailable module"}>
                            {module?.icon || "◇"}
                          </span>
                        )
                      })}
                    </div>
                  )}
                  {data.skillRestrictions
                    .filter((link) => link.character_skill_id === characterSkill.id)
                    .map((link) => lookups.restrictionById.get(link.restriction_id))
                    .filter((restriction): restriction is SkillRestrictionDef => Boolean(restriction)).length > 0 && (
                      <div className="character-summary-skill-restrictions">
                        <strong>Restrictions:</strong>{" "}
                        {data.skillRestrictions
                          .filter((link) => link.character_skill_id === characterSkill.id)
                          .map((link) => lookups.restrictionById.get(link.restriction_id)?.name)
                          .filter((name): name is string => Boolean(name))
                          .join(", ")}
                      </div>
                    )}
                  {characterSkill.notes?.trim() && <small className="character-summary-skill-notes">{characterSkill.notes}</small>}
                </article>
              )
            })}
          </div>
        )}
        {!referencesLoaded && <p className="character-summary-muted">Loading catalog details…</p>}
      </section>

      <section className="character-summary-publishable">
        <label className="character-summary-publishable-control">
          <input
            type="checkbox"
            checked={data.character.status === "active"}
            onChange={(event) => { void onPublishableChange(event.target.checked) }}
          />
          <span>
            <strong>Publishable</strong>
            <small>Allow this character to be public in the database. The character catalog will be added separately.</small>
          </span>
        </label>
      </section>
    </div>
  )
}
