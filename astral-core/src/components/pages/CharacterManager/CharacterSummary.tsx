import { useEffect, useMemo, useState } from "react"
import { fetchItemsByIds } from "../../../services/ItemService"
import { fetchAstralCoresByIds } from "../../../services/AstralCoreService"
import { fetchModulesByIds } from "../../../services/ModuleService"
import { fetchPerksByIds } from "../../../services/PerkService"
import { fetchSkillsByIdsFull } from "../../../services/SkillService"
import { loadCharacterPerkModules, getCharacterSkillSPMultiplier } from "../../../services/CharacterSelfCoreService"
import { useSkillRestrictionStore } from "../../../db/store/SkillRestrictionStore"
import { useCharacterStore } from "../../../manager/CharacterStore"
import { useComputedSecondaryStats } from "../../../manager/DerivedStats"
import { buildCharacterSkillView, buildPerkGrantedSkills } from "../../../manager/characterSkillUtils"
import SkillCard from "../Catalog/skills/SkillCard"
import SkillDetailView from "../Catalog/skills/SkillDetailView"
import ContentDetailModal from "../../ui/ContentDetailModal"
import RichText from "../../ui/RichText"
import "../../styles/CharacterManagerCompactOverrides.scss"
import type { AstralCore, Item, Module, Perk, SkillWithModules, SkillRestrictionDef, CharacterPerkModule } from "../../../types/Types"

const PRIMARY_STATS = [
  { key: "mig_dice", tempKey: "mig_temp", label: "MIG" },
  { key: "dex_dice", tempKey: "dex_temp", label: "DEX" },
  { key: "wlp_dice", tempKey: "wlp_temp", label: "WLP" },
  { key: "int_dice", tempKey: "int_temp", label: "INT" },
  { key: "stl_dice", tempKey: "stl_temp", label: "STL" },
] as const

const SECONDARY_STATS = [
  { key: "df", label: "DF" }, { key: "dm", label: "DM" }, { key: "impr", label: "IMPR" },
  { key: "mov", label: "MOV" }, { key: "atk", label: "ATK" }, { key: "dmg", label: "DMG" },
  { key: "equip", label: "EQUIP" }, { key: "jobs", label: "JOBS" },
] as const

const modifierTone = (modifier: number) => modifier < 0 ? "is-negative" : modifier > 0 ? "is-positive" : "is-zero"

function mergeById<T extends { id: string }>(...lists: T[][]): T[] {
  return [...new Map(lists.flat().map((item) => [item.id, item])).values()]
}

function toRestrictionDef(perk: Perk): SkillRestrictionDef {
  return { id: perk.id, created_by: perk.created_by, creator_tag: perk.creator_tag, name: perk.name, description: perk.description, slots_bonus: perk.slots_bonus ?? 0, ep_cost: 0, no_passive: false }
}

function ResourceBar({ label, current, maximum, kind }: { label: string; current: number; maximum: number; kind: "hp" | "ep" }) {
  const safeMaximum = Math.max(0, maximum)
  const percentage = safeMaximum > 0 ? Math.max(0, Math.min(100, (current / safeMaximum) * 100)) : 0
  return <div className={`character-summary-resource character-summary-resource-${kind}`}>
    <div className="character-summary-resource-heading"><strong>{label}</strong><span>{current} <span>/</span> {maximum}</span></div>
    <div className="character-summary-resource-track" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={safeMaximum} aria-valuenow={Math.max(0, Math.min(current, safeMaximum))}><div className="character-summary-resource-fill" style={{ width: `${percentage}%` }} /></div>
  </div>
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
  const restrictionDefs = useSkillRestrictionStore((state) => state.defs)
  const restrictionsLoaded = useSkillRestrictionStore((state) => state.loaded)
  const loadRestrictionDefs = useSkillRestrictionStore((state) => state.load)

  const characterId = data?.character.id ?? null
  const perkRowIds = useMemo(() => new Set((data?.perks ?? []).map((entry) => entry.id)), [data?.perks])
  const skillIdsKey = [...new Set((data?.skills ?? []).map((entry) => entry.base_skill_id))].sort().join("|")
  const moduleIdsKey = [...new Set([...(data?.modules ?? []).map((entry) => entry.module_id), ...(data?.skillModules ?? []).map((entry) => entry.module_id)])].sort().join("|")
  const perkIdsKey = [...new Set([...(data?.perks ?? []).map((entry) => entry.perk_id), ...(data?.skillRestrictions ?? []).map((entry) => entry.restriction_id)])].sort().join("|")
  const itemIdsKey = [...new Set((data?.items ?? []).filter((entry) => entry.equipped && Number(entry.quantity) > 0).map((entry) => entry.item_id))].sort().join("|")

  useEffect(() => { if (!restrictionsLoaded) void loadRestrictionDefs() }, [restrictionsLoaded, loadRestrictionDefs])
  useEffect(() => {
    if (!characterId) {
      setSkills([]); setModules([]); setPerks([]); setCores([]); setItems([]); setPerkModuleRows([]); setReferencesLoaded(false)
      return
    }
    let cancelled = false
    setReferencesLoaded(false)
    void (async () => {
      const [skillDefinitions, perkDefinitions, equippedItems, characterPerkModules] = await Promise.all([
        skillIdsKey ? fetchSkillsByIdsFull(skillIdsKey.split("|")) : Promise.resolve([]),
        perkIdsKey ? fetchPerksByIds(perkIdsKey.split("|")) : Promise.resolve([]),
        itemIdsKey ? fetchItemsByIds(itemIdsKey.split("|")) : Promise.resolve([]),
        loadCharacterPerkModules(characterId, perkRowIds),
      ])
      // Skill definitions already contain the fully resolved module definitions.
      // Reuse those records and only request learned/perk modules not covered by
      // that first lookup instead of issuing the same module query twice.
      const embeddedSkillModules = skillDefinitions.flatMap((skill) =>
        skill.modules.map((slot) => slot?.module).filter((module): module is Module => Boolean(module)),
      )
      const embeddedModuleIds = new Set(embeddedSkillModules.map((module) => module.id))
      const referencedModuleIds = [...new Set([
        ...(moduleIdsKey ? moduleIdsKey.split("|") : []),
        ...characterPerkModules.map((row) => row.module_id),
      ])].filter((id) => !embeddedModuleIds.has(id))
      const coreIds = [...new Set(perkDefinitions.map((perk) => perk.astral_core_id).filter((id): id is string => Boolean(id)))]
      const [additionalModules, referencedCores] = await Promise.all([
        referencedModuleIds.length ? fetchModulesByIds(referencedModuleIds) : Promise.resolve([]),
        coreIds.length ? fetchAstralCoresByIds(coreIds) : Promise.resolve([]),
      ])
      const referencedModules = mergeById(embeddedSkillModules, additionalModules)
      if (cancelled) return
      setSkills(skillDefinitions); setModules(referencedModules); setPerks(perkDefinitions); setCores(referencedCores); setItems(equippedItems); setPerkModuleRows(characterPerkModules); setReferencesLoaded(true)
    })().catch((error) => { console.error("Failed to load character summary references", error); if (!cancelled) setReferencesLoaded(true) })
    return () => { cancelled = true }
  }, [characterId, skillIdsKey, moduleIdsKey, perkIdsKey, itemIdsKey, perkRowIds])

  const lookups = useMemo(() => ({
    skillById: new Map(skills.map((skill) => [skill.id, skill])),
    moduleById: Object.fromEntries(modules.map((module) => [module.id, module])),
    perkById: new Map(perks.map((perk) => [perk.id, perk])),
    coreById: new Map(cores.map((core) => [core.id, core])),
    itemById: new Map(items.map((item) => [item.id, item])),
  }), [skills, modules, perks, cores, items])

  const restrictionDefinitions: SkillRestrictionDef[] = useMemo(() => mergeById(restrictionDefs, perks.filter((perk) => perk.perk_type === "Restricción").map(toRestrictionDef)), [restrictionDefs, perks])
  const SummarySkillDetail = useMemo(() => function SummarySkillDetailView({ item }: { item: SkillWithModules }) {
    return <SkillDetailView item={item} restrictionDefinitions={restrictionDefinitions} />
  }, [restrictionDefinitions])

  const perkGroups = useMemo(() => {
    const groups = new Map<string, { coreId: string; coreName: string; perks: Array<{ key: string; perk: Perk }> }>()
    for (const [index, learned] of (data?.perks ?? []).entries()) {
      const perk = lookups.perkById.get(learned.perk_id)
      if (!perk || perk.perk_type === "Restricción") continue
      const coreId = perk.astral_core_id ?? "neutral"
      const coreName = coreId === "neutral" ? "Sin Astral Core" : lookups.coreById.get(coreId)?.name ?? "Other"
      const current = groups.get(coreId) ?? { coreId, coreName, perks: [] }
      // Key the rendered card by the owned character_perks row, not the shared
      // catalogue perk ID. A character can own separate instances of one perk.
      current.perks.push({ key: `${learned.id || perk.id}:${index}`, perk })
      groups.set(coreId, current)
    }
    return [...groups.values()].sort((a, b) => (a.coreId === "neutral" ? -1 : b.coreId === "neutral" ? 1 : a.coreName.localeCompare(b.coreName)))
  }, [data?.perks, lookups.coreById, lookups.perkById])

  const equippedItems = useMemo(() => (data?.items ?? [])
    .filter((row) => row.equipped && Number(row.quantity) > 0)
    .flatMap((row) => {
      const source = lookups.itemById.get(row.item_id)
      if (!source || source.item_type !== "equipment") return []
      return [{ ...source, name: row.name_override?.trim() || source.name, description: row.description_override ?? source.description, inventoryRowId: row.id }]
    }), [data?.items, lookups.itemById])

  const equippedItemSkills = useMemo(() => {
    if (!data) return []
    return (data.items ?? []).flatMap((row) => {
      if (!row.equipped || Number(row.quantity) <= 0) return []
      const item = lookups.itemById.get(row.item_id)
      if (!item || item.item_type === "component") return []
      const itemTitle = row.name_override?.trim() || item.name
      return (item.skills ?? []).map((skill, index) => ({
        inventoryId: row.id,
        skill: { ...skill, name: `${itemTitle} - ${skill.name}` },
        key: `${row.id}:${skill.id}:${index}`,
      }))
    })
  }, [data, lookups.itemById])

  const perkGrantedSkills = useMemo(() => data ? buildPerkGrantedSkills({ data, perks, perkModuleRows, modulesById: lookups.moduleById, restrictionDefinitions }) : [], [data, perks, perkModuleRows, lookups.moduleById, restrictionDefinitions])
  const characterSkillCards = useMemo(() => {
    if (!data) return []
    return [...data.skills]
      .sort((a, b) => (a.sort_order ?? Number.MAX_SAFE_INTEGER) - (b.sort_order ?? Number.MAX_SAFE_INTEGER) || a.created_at.localeCompare(b.created_at))
      .flatMap((characterSkill) => {
        const definition = lookups.skillById.get(characterSkill.base_skill_id)
        if (!definition) return []
        const skill = buildCharacterSkillView({ characterSkillId: characterSkill.id, definition, data, modulesById: lookups.moduleById })
        const baseCost = skill.modules.reduce((sum, slot) => sum + (slot?.module?.tier ?? 0), 0)
        return [{ ...skill, spCost: baseCost * getCharacterSkillSPMultiplier(skill.restriction_ids ?? [], restrictionDefinitions) }]
      })
  }, [data, lookups.skillById, lookups.moduleById, restrictionDefinitions])

  if (!data || !computed) return <p className="character-section-empty">Select a character to see its summary.</p>

  return <div className="character-summary-sheet">
    <section className="character-summary-block character-summary-stats">
      <div className="character-summary-block-heading"><h3>Stats</h3></div>
      <div className="character-summary-resource-grid">
        <ResourceBar label="HP" current={computed.currentHp} maximum={computed.maxHp} kind="hp" />
        <ResourceBar label="EP" current={computed.currentEp} maximum={computed.maxEp} kind="ep" />
      </div>
      <div className="character-summary-primary-grid" aria-label="Primary stats">
        {PRIMARY_STATS.map(({ key, tempKey, label }) => {
          const statKey = String(key).replace("_dice", "")
          const permanentUpgrade = data.statModifiers
            .filter((entry) => entry.stat === statKey && entry.type === "flat" && (entry.source_type === "stat_progression" || entry.source_type === "stat_tree_root"))
            .reduce((sum, entry) => sum + entry.value, 0)
          const otherFlatModifier = data.statModifiers
            .filter((entry) => entry.stat === statKey && entry.type === "flat" && entry.source_type !== "stat_progression" && entry.source_type !== "stat_tree_root")
            .reduce((sum, entry) => sum + entry.value, 0)
          const temporaryBonus = data.stats[tempKey]
          const computedKey = `${statKey}Dice` as "migDice" | "dexDice" | "wlpDice" | "intDice" | "stlDice"
          const totalModifier = permanentUpgrade + otherFlatModifier + temporaryBonus
          const displayedBase = data.stats[key] + permanentUpgrade
          return <div className="character-summary-primary-stat" key={key}>
            <strong className={modifierTone(totalModifier)}>{`d${computed[computedKey]}`}</strong>
            <span>{label}</span>
            {(otherFlatModifier !== 0 || temporaryBonus !== 0) && <small className={`character-stat-modifier ${modifierTone(otherFlatModifier + temporaryBonus)}`}>d{displayedBase}{otherFlatModifier ? ` + (${otherFlatModifier})` : ""}{temporaryBonus ? ` + (${temporaryBonus})` : ""}</small>}
          </div>
        })}
      </div>
      <div className="character-summary-secondary-grid" aria-label="Secondary stats">
        {SECONDARY_STATS.map(({ key, label }) => <div className="character-summary-secondary-stat" key={key}><strong>{computed[key]}</strong><span>{label}</span></div>)}
      </div>
    </section>

    {referencesLoaded && perkGroups.length > 0 && <section className="character-summary-block">
      <div className="character-summary-block-heading"><h3>Perks</h3></div>
      <div className="character-summary-perk-groups">
        {perkGroups.map((group) => <div className="character-summary-perk-group" key={group.coreId}><h4>{group.coreName}</h4><div className="character-summary-perk-list">{group.perks.map(({ key, perk }) => <div className="character-summary-perk" key={key}>{perk.icon && <span className="character-summary-perk-icon">{perk.icon}</span>}<span>{perk.name}</span></div>)}</div></div>)}
      </div>
    </section>}

    {referencesLoaded && equippedItems.length > 0 && <section className="character-summary-block">
      <div className="character-summary-block-heading"><h3>Equipment</h3></div>
      <div className="character-summary-equipment-grid">
        {equippedItems.map((item) => <article className="character-summary-equipment-card" key={item.inventoryRowId}>
          {item.icon && <span className="character-summary-equipment-icon">{item.icon}</span>}
          <div><strong>{item.name}</strong>{item.description && <p><RichText text={item.description} /></p>}
            {(item.passive_effects_data ?? []).length > 0 && <ul className="character-summary-equipment-effects">{item.passive_effects_data?.map((effect) => <li key={effect.id}><strong>{effect.title}</strong> <RichText text={effect.description} /></li>)}</ul>}
          </div>
        </article>)}
      </div>
    </section>}

    {referencesLoaded && (perkGrantedSkills.length > 0 || characterSkillCards.length > 0 || equippedItemSkills.length > 0) && <section className="character-summary-block">
      <div className="character-summary-block-heading"><h3>Skills</h3></div>
      <div className="character-summary-skill-grid">
        {perkGrantedSkills.map(({ perkId, skill }) => <SkillCard key={`perk-${perkId}`} item={skill} selected={false} compact onClick={() => setSelectedSkill(skill)} />)}
        {characterSkillCards.map((skill) => <SkillCard key={`character-${skill.id}`} item={skill} selected={false} compact onClick={() => setSelectedSkill(skill)} />)}
        {equippedItemSkills.map(({ key, skill }) => <SkillCard key={`item-${key}`} item={skill} selected={false} compact onClick={() => setSelectedSkill(skill)} />)}
      </div>
    </section>}

    <ContentDetailModal item={selectedSkill} DetailView={SummarySkillDetail} onClose={() => setSelectedSkill(null)} />
    <section className="character-summary-publishable">
      <label className="character-summary-publishable-control"><input type="checkbox" checked={data.character.status === "active"} onChange={(event) => { void onPublishableChange(event.target.checked) }} /><span><strong>Public</strong></span></label>
    </section>
  </div>
}
