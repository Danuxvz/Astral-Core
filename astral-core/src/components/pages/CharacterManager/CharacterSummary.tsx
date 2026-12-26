import { useEffect, useMemo, useState } from "react"
import { fetchItems, fetchUserItems } from "../../../services/ItemService"
import { fetchAstralCores } from "../../../services/AstralCoreService"
import { fetchModules, fetchUserModules, fetchModulesByIds } from "../../../services/ModuleService"
import { fetchPerks, fetchUserPerks, fetchPerksByIds } from "../../../services/PerkService"
import { fetchAllSkillsFull, fetchUserSkillsFull } from "../../../services/SkillService"
import { loadCharacterPerkModules } from "../../../services/CharacterSelfCoreService"
import { useCharacterStore } from "../../../manager/CharacterStore"
import { useComputedSecondaryStats } from "../../../manager/DerivedStats"
import { buildCharacterSkillView, buildPerkGrantedSkills } from "../../../manager/characterSkillUtils"
import SkillCard from "../Catalog/skills/SkillCard"
import SkillDetailView from "../Catalog/skills/SkillDetailView"
import ContentDetailModal from "../../ui/ContentDetailModal"
import type { AstralCore, Item, Module, Perk, SkillWithModules, SkillRestrictionDef, CharacterPerkModule } from "../../../types/Types"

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
const modifierTone = (modifier: number) => modifier < 0 ? "is-negative" : modifier > 0 ? "is-positive" : "is-zero"

function mergeById<T extends { id: string }>(...lists: T[][]): T[] {
  return [...new Map(lists.flat().map((item) => [item.id, item])).values()]
}

function ResourceBar({ label, current, maximum, kind }: { label: string; current: number; maximum: number; kind: "hp" | "ep" }) {
  const safeMaximum = Math.max(0, maximum)
  const percentage = safeMaximum > 0 ? Math.max(0, Math.min(100, (current / safeMaximum) * 100)) : 0
  return (
    <div className={`character-summary-resource character-summary-resource-${kind}`}>
      <div className="character-summary-resource-heading"><strong>{label}</strong><span>{current} <span>/</span> {maximum}</span></div>
      <div className="character-summary-resource-track" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={safeMaximum} aria-valuenow={Math.max(0, Math.min(current, safeMaximum))}>
        <div className="character-summary-resource-fill" style={{ width: `${percentage}%` }} />
      </div>
    </div>
  )
}

interface CharacterSummaryProps { onPublishableChange: (publishable: boolean) => Promise<void> }

export default function CharacterSummary({ onPublishableChange }: CharacterSummaryProps) {
  const data = useCharacterStore((state) => state.data)
  const computed = useComputedSecondaryStats()
  const [skills, setSkills] = useState<SkillWithModules[]>([])
  const [modules, setModules] = useState<Module[]>([])
  const [perks, setPerks] = useState<Perk[]>([])
  const [cores, setCores] = useState<AstralCore[]>([])
  const [items, setItems] = useState<Item[]>([])
  const [perkModuleRows, setPerkModuleRows] = useState<CharacterPerkModule[]>([])
  const [referencesLoaded, setReferencesLoaded] = useState(false)
  const [selectedSkill, setSelectedSkill] = useState<SkillWithModules | null>(null)

  const characterId = data?.character.id ?? null
  const ownerId = data?.character.user_id ?? data?.character.created_by ?? null
  const moduleIdsKey = [...new Set([
    ...(data?.modules ?? []).map((entry) => entry.module_id),
    ...(data?.skillModules ?? []).map((entry) => entry.module_id),
  ])].sort().join("|")
  const perkIdsKey = [...new Set((data?.perks ?? []).map((entry) => entry.perk_id))].sort().join("|")
  const characterSkillDefinitionIds = new Set((data?.skills ?? []).map((skill) => skill.base_skill_id))
  const referencedRestrictionIdsKey = [...new Set(
    skills.filter((skill) => characterSkillDefinitionIds.has(skill.id)).flatMap((skill) => skill.restriction_ids ?? []),
  )].sort().join("|")
  const perkRowIds = useMemo(() => new Set((data?.perks ?? []).map((entry) => entry.id)), [data?.perks])

  useEffect(() => {
    if (!characterId) return
    let cancelled = false
    setReferencesLoaded(false)
    void (async () => {
      const [publicSkills, userSkills, publicModules, userModules, publicPerks, userPerks, coreRows, publicItems, userItems, moduleRows] = await Promise.all([
        fetchAllSkillsFull(),
        ownerId ? fetchUserSkillsFull(ownerId) : Promise.resolve([]),
        fetchModules(),
        ownerId ? fetchUserModules(ownerId) : Promise.resolve([]),
        fetchPerks(),
        ownerId ? fetchUserPerks(ownerId) : Promise.resolve([]),
        fetchAstralCores(),
        fetchItems(),
        ownerId ? fetchUserItems(ownerId) : Promise.resolve([]),
        loadCharacterPerkModules(characterId, perkRowIds),
      ])
      const allReferencedModuleIds = [...new Set([
        ...(moduleIdsKey ? moduleIdsKey.split("|") : []),
        ...moduleRows.map((row) => row.module_id),
      ])]
      const ownedModules = allReferencedModuleIds.length ? await fetchModulesByIds(allReferencedModuleIds) : []
      const ownedPerks = perkIdsKey ? await fetchPerksByIds(perkIdsKey.split("|")) : []
      if (cancelled) return
      setSkills(mergeById(publicSkills, userSkills))
      setModules(mergeById(publicModules, userModules, ownedModules))
      setPerks(mergeById(publicPerks, userPerks, ownedPerks))
      setCores(coreRows)
      setItems(mergeById(publicItems, userItems))
      setPerkModuleRows(moduleRows)
      setReferencesLoaded(true)
    })().catch((error) => {
      console.error("Failed to load character summary references", error)
      if (!cancelled) setReferencesLoaded(true)
    })
    return () => { cancelled = true }
  }, [characterId, ownerId, moduleIdsKey, perkIdsKey, perkRowIds])

  useEffect(() => {
    if (!referencedRestrictionIdsKey) return
    let cancelled = false
    void fetchPerksByIds(referencedRestrictionIdsKey.split("|")).then((definitions) => {
      if (cancelled || definitions.length === 0) return
      setPerks((current) => mergeById(current, definitions))
    }).catch((error) => console.warn("Could not resolve restrictions referenced by character skills", error))
    return () => { cancelled = true }
  }, [referencedRestrictionIdsKey])

  const lookups = useMemo(() => {
    const skillById = new Map(skills.map((skill) => [skill.id, skill]))
    const moduleById = Object.fromEntries(modules.map((module) => [module.id, module]))
    const perkById = new Map(perks.map((perk) => [perk.id, perk]))
    const coreById = new Map(cores.map((core) => [core.id, core]))
    const itemById = new Map(items.map((item) => [item.id, item]))
    return { skillById, moduleById, perkById, coreById, itemById }
  }, [skills, modules, perks, cores, items])

  const perkGroups = useMemo(() => {
    const groups = new Map<string, { coreId: string; coreName: string; perks: Perk[] }>()
    for (const learned of data?.perks ?? []) {
      const perk = lookups.perkById.get(learned.perk_id)
      if (!perk || perk.perk_type === "Restricción") continue
      const coreId = perk.astral_core_id ?? "origin"
      const coreName = coreId === "origin" ? "Origin" : lookups.coreById.get(coreId)?.name ?? "Other"
      const current = groups.get(coreId) ?? { coreId, coreName, perks: [] }
      current.perks.push(perk)
      groups.set(coreId, current)
    }
    return [...groups.values()].sort((a, b) => (a.coreId === "origin" ? -1 : b.coreId === "origin" ? 1 : a.coreName.localeCompare(b.coreName)))
  }, [data?.perks, lookups.coreById, lookups.perkById])

  const equippedItems = useMemo(() => (data?.items ?? [])
    .filter((entry) => entry.equipped)
    .map((entry) => lookups.itemById.get(entry.item_id))
    .filter((item): item is Item => item?.item_type === "equipment"), [data?.items, lookups.itemById])

  const perkGrantedSkills = useMemo(() => data
    ? buildPerkGrantedSkills({ data, perks, perkModuleRows, modulesById: lookups.moduleById })
    : [], [data, perks, perkModuleRows, lookups.moduleById])

  const restrictionDefinitions: SkillRestrictionDef[] = useMemo(() => {
    return perks.filter((perk) => perk.perk_type === "Restricción").map((perk) => ({
      id: perk.id,
      created_by: perk.created_by,
      creator_tag: perk.creator_tag,
      name: perk.name,
      description: perk.description,
      slots_bonus: perk.slots_bonus ?? 0,
      ep_cost: 0,
      no_passive: false,
    }))
  }, [perks])

  const SummarySkillDetail = useMemo(() => function SummarySkillDetailView({ item }: { item: SkillWithModules }) {
    return <SkillDetailView item={item} restrictionDefinitions={restrictionDefinitions} />
  }, [restrictionDefinitions])

  const characterSkillCards = useMemo(() => {
    if (!data) return []
    return [...data.skills]
      .sort((a, b) => (a.sort_order ?? Number.MAX_SAFE_INTEGER) - (b.sort_order ?? Number.MAX_SAFE_INTEGER) || a.created_at.localeCompare(b.created_at))
      .flatMap((characterSkill) => {
        const definition = lookups.skillById.get(characterSkill.base_skill_id)
        if (!definition) return []
        return [buildCharacterSkillView({ characterSkillId: characterSkill.id, definition, data, modulesById: lookups.moduleById })]
      })
  }, [data, lookups.skillById, lookups.moduleById])

  if (!data || !computed) return <p className="character-section-empty">Select a character to see its summary.</p>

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
            return <div className="character-summary-primary-stat" key={key}><strong className={modifierTone(modifier)}>d{clampPrimaryDie(data.stats[key] + modifier)}</strong><span>{label}</span>{modifier !== 0 && <small className={`character-stat-modifier ${modifierTone(modifier)}`}>d{data.stats[key]} + ({modifier})</small>}</div>
          })}
        </div>
        <div className="character-summary-secondary-grid" aria-label="Secondary stats">
          {SECONDARY_STATS.map(({ key, label }) => <div className="character-summary-secondary-stat" key={key}><strong>{computed[key]}</strong><span>{label}</span></div>)}
        </div>
      </section>

      <section className="character-summary-block">
        <div className="character-summary-block-heading"><h3>Perks by Astral Core</h3></div>
        {perkGroups.length === 0 ? <p className="character-summary-empty">No perks learned yet.</p> : (
          <div className="character-summary-perk-groups">
            {perkGroups.map((group) => <div className="character-summary-perk-group" key={group.coreId}><h4>{group.coreName}</h4><div className="character-summary-perk-list">{group.perks.map((perk) => <div className="character-summary-perk" key={perk.id}>{perk.icon && <span className="character-summary-perk-icon">{perk.icon}</span>}<span>{perk.name}</span></div>)}</div></div>)}
          </div>
        )}
      </section>

      <section className="character-summary-block">
        <div className="character-summary-block-heading"><h3>Equipment</h3></div>
        {equippedItems.length === 0 ? <p className="character-summary-empty">No equipment equipped.</p> : (
          <div className="character-summary-equipment-grid">
            {equippedItems.map((item) => <article className="character-summary-equipment-card" key={item.id}>{item.icon && <span className="character-summary-equipment-icon">{item.icon}</span>}<div><strong>{item.name}</strong>{item.description && <p>{item.description}</p>}{(item.passive_effects_data ?? []).length > 0 && <ul className="character-summary-equipment-effects">{item.passive_effects_data?.map((effect) => <li key={effect.id}><strong>{effect.title}</strong>: {effect.description}</li>)}</ul>}</div></article>)}
          </div>
        )}
      </section>

      <section className="character-summary-block">
        <div className="character-summary-block-heading"><h3>Skills</h3></div>
        {!referencesLoaded ? <p className="character-summary-muted">Loading skill details…</p> : perkGrantedSkills.length === 0 && characterSkillCards.length === 0 ? <p className="character-summary-empty">No skills learned yet.</p> : (
          <div className="character-summary-skill-groups">
            {perkGrantedSkills.length > 0 && <div className="character-summary-skill-group"><h4>Skills from perks</h4><div className="character-summary-skill-grid">{perkGrantedSkills.map(({ perkId, skill }) => <SkillCard key={perkId} item={skill} selected={false} onClick={() => setSelectedSkill(skill)} />)}</div></div>}
            {characterSkillCards.length > 0 && <div className="character-summary-skill-group"><h4>Character skills</h4><div className="character-summary-skill-grid">{characterSkillCards.map((skill) => <SkillCard key={skill.id} item={skill} selected={false} onClick={() => setSelectedSkill(skill)} />)}</div></div>}
          </div>
        )}
      </section>

      <ContentDetailModal item={selectedSkill} DetailView={SummarySkillDetail} onClose={() => setSelectedSkill(null)} />

      <section className="character-summary-publishable">
        <label className="character-summary-publishable-control">
          <input type="checkbox" checked={data.character.status === "active"} onChange={(event) => { void onPublishableChange(event.target.checked) }} />
          <span><strong>Publishable</strong><small>Allow this character to be public in the database. The character catalog will be added separately.</small></span>
        </label>
      </section>
    </div>
  )
}
