
import { supabase } from "../db/Supabase"
import { db } from "../db/Dexie"
import type { Character, CharacterStats, CharacterSecondaryStats, LocalContent } from "../types/Types"
import { markDirty } from "../manager/syncHelper"
import { fetchSkillsByIdsFull } from "./SkillService"
import { fetchItemsByIds } from "./ItemService"
import { fetchPerksByIds } from "./PerkService"
import { fetchModulesByIds } from "./ModuleService"
import { buildCharacterSkillView, buildPerkGrantedSkills } from "../manager/characterSkillUtils"
import type { CharacterFullData } from "../manager/CharacterStore"
import type { SkillWithModules, Module } from "../types/Types"

export interface PublishedCharacterSummary {
  id: string
  name: string
  description: string
  image_url: string | null
  character_kind: "character" | "npc"
  created_by: string
  creator_tag: string | null
  status: string
  tags: string[]
  inherit_stats: boolean
  inherit_skills: boolean
  primary: Pick<CharacterStats, "mig_dice" | "dex_dice" | "wlp_dice" | "int_dice" | "stl_dice">
  secondary: Array<{ id: string; label: string; value: number; position: number; inherited?: boolean }>
  perks: string[]
  skills: string[]
  skillDetails: SkillWithModules[]
  resources: { hpCurrent: number; hpMaximum: number; epCurrent: number; epMaximum: number }
  equipment: string[]
}

export interface NpcEditorPayload {
  id?: string
  name: string
  description: string
  image_url: string
  tags: string[]
  published: boolean
  inheritStats: boolean
  inheritSkills: boolean
  primary: { mig: number; dex: number; wlp: number; int: number; stl: number }
  secondary: Array<{ id: string; label: string; value: number; position: number; inherited?: boolean }>
  perkIds: string[]
  skillIds: string[]
  itemIds: string[]
}

async function readRows(table: string, characterIds: string[]) {
  if (!characterIds.length) return []
  const { data, error } = await (supabase.from(table) as any).select("*").in("character_id", characterIds)
  if (error) throw error
  return data ?? []
}

async function buildSummaries(rows: any[]): Promise<PublishedCharacterSummary[]> {
  if (!rows.length) return []
  const ids = rows.map((row) => String(row.id))

  const [
    statsRows,
    secondaryRows,
    customSecondaryRows,
    statModifierRows,
    perkRows,
    skillRows,
    itemRows,
    characterModules,
    perkModuleRows,
  ] = await Promise.all([
    readRows("character_stats", ids),
    readRows("character_secondary_stats", ids),
    readRows("npc_secondary_stats", ids).catch((error) => {
      if (rows.some((row) => row.character_kind === "npc")) throw error
      return []
    }),
    readRows("stat_modifiers", ids),
    readRows("character_perks", ids),
    readRows("character_skills", ids),
    readRows("character_items", ids),
    readRows("character_modules", ids),
    readRows("character_perk_modules", ids),
  ])

  const skillRowIds = skillRows.map((row: any) => String(row.id))
  const [skillModuleRows, skillRestrictionRows] = skillRowIds.length ? await Promise.all([
    (supabase.from("character_skill_modules") as any).select("*").in("character_skill_id", skillRowIds),
    (supabase.from("character_skill_restrictions") as any).select("*").in("character_skill_id", skillRowIds),
  ]).then(([modulesResult, restrictionsResult]) => {
    if (modulesResult.error) throw modulesResult.error
    if (restrictionsResult.error) throw restrictionsResult.error
    return [modulesResult.data ?? [], restrictionsResult.data ?? []]
  }) : [[], []]

  const uniqueStringIds = (values: unknown[]): string[] =>
    [...new Set(values.map((value) => String(value ?? "").trim()).filter((value): value is string => value.length > 0))]
  const perkIds = uniqueStringIds(perkRows.map((row: any) => row.perk_id))
  const restrictionIds = uniqueStringIds(skillRestrictionRows.map((row: any) => row.restriction_id))
  const baseSkillIds = uniqueStringIds(skillRows.map((row: any) => row.base_skill_id))
  const itemIds = uniqueStringIds(itemRows.map((row: any) => row.item_id))
  const moduleIds = uniqueStringIds([
    ...characterModules.map((row: any) => row.module_id),
    ...skillModuleRows.map((row: any) => row.module_id),
    ...perkModuleRows.map((row: any) => row.module_id),
  ])

  const [perkDefinitions, skillDefinitions, itemDefinitions, resolvedModules] = await Promise.all([
    fetchPerksByIds([...new Set<string>([...perkIds, ...restrictionIds])]),
    baseSkillIds.length ? fetchSkillsByIdsFull(baseSkillIds) : Promise.resolve([]),
    itemIds.length ? fetchItemsByIds(itemIds) : Promise.resolve([]),
    moduleIds.length ? fetchModulesByIds(moduleIds) : Promise.resolve([]),
  ])
  const skillDefinitionById = new Map(skillDefinitions.map((skill) => [skill.id, skill]))
  const itemDefinitionById = new Map(itemDefinitions.map((item) => [item.id, item]))
  const perkDefinitionById = new Map(perkDefinitions.map((perk) => [perk.id, perk]))
  const modulesById: Record<string, Module> = Object.fromEntries(resolvedModules.map((module) => [module.id, module]))
  for (const skill of skillDefinitions) {
    for (const slot of skill.modules) if (slot?.module) modulesById[slot.module.id] = slot.module
  }
  for (const item of itemDefinitions) {
    for (const skill of item.skills ?? []) for (const slot of skill.modules) if (slot?.module) modulesById[slot.module.id] = slot.module
  }

  const statsByCharacter = new Map(statsRows.map((row: any) => [String(row.character_id), row]))
  const secondaryByCharacter = new Map(secondaryRows.map((row: any) => [String(row.character_id), row]))
  const statModifiersByCharacter = groupRows(statModifierRows)
  const perkRowsByCharacter = groupRows(perkRows)
  const skillRowsByCharacter = groupRows(skillRows)
  const itemRowsByCharacter = groupRows(itemRows)
  const moduleRowsByCharacter = groupRows(characterModules)
  const perkModuleRowsByCharacter = groupRows(perkModuleRows)

  return rows.map((row) => {
    const characterId = String(row.id)
    const stats = statsByCharacter.get(characterId) as any
    const secondary = secondaryByCharacter.get(characterId) as any

    // Laboratory upgrades are stored as flat stat modifiers.
    // Temporary modifiers are deliberately excluded from catalog values.
    const ownStatModifiers = statModifiersByCharacter.get(characterId) ?? []
    const getFlatModifier = (stat: string): number =>
      ownStatModifiers
        .filter((modifier: any) => modifier.stat === stat && modifier.type === "flat")
        .reduce((sum: number, modifier: any) => sum + Number(modifier.value ?? 0), 0)

    const clampPrimaryDie = (value: number) => Math.min(12, Math.max(6, value))
    const getPrimaryDie = (stat: "mig" | "dex" | "wlp" | "int" | "stl") =>
      clampPrimaryDie(Number(stats?.[`${stat}_dice`] ?? 8) + getFlatModifier(stat))

    const primaryValues = {
      mig: getPrimaryDie("mig"),
      dex: getPrimaryDie("dex"),
      wlp: getPrimaryDie("wlp"),
      int: getPrimaryDie("int"),
      stl: getPrimaryDie("stl"),
    }

    // Match the permanent secondary-stat calculations used by DerivedStats.ts.
    // No *_temp fields or temporary stat modifiers are included.
    const derivedSecondary = {
      hp: 3 * primaryValues.mig + getFlatModifier("hp"),
      ep: primaryValues.wlp + getFlatModifier("ep"),
      df: primaryValues.dex + getFlatModifier("df"),
      dm: primaryValues.int + getFlatModifier("dm"),
      impr: Math.max(0, Math.floor((primaryValues.stl - 6) / 2)) + getFlatModifier("impr"),
      mov: Math.floor((primaryValues.mig + primaryValues.dex) / 2) + getFlatModifier("mov"),
      atk: getFlatModifier("atk"),
      dmg: getFlatModifier("dmg"),
    }

    const customRows = customSecondaryRows
      .filter((entry: any) => String(entry.character_id) === characterId)
      .sort((a: any, b: any) => Number(a.position ?? 0) - Number(b.position ?? 0))
    const customByLabel = new Map<string, any>(customRows.map((entry: any) => [String(entry.label ?? "").trim().toUpperCase(), entry]))
    const customValues = new Map<string, number>(customRows.map((entry: any): [string, number] => [String(entry.label ?? "").trim().toUpperCase(), Number(entry.value ?? 0)]))

    const npcSecondaryDefaults: Array<[string, number]> = [["HP", 24], ["EP", 8], ["DF", 8], ["DM", 8], ["IMPR", 1], ["MOV", 8], ["ATK", 0], ["DMG", 0]]

    const standardStats = [
      ["HP", derivedSecondary.hp, secondary?.hp],
      ["EP", derivedSecondary.ep, secondary?.ep],
      ["DF", derivedSecondary.df, secondary?.df],
      ["DM", derivedSecondary.dm, secondary?.dm],
      ["IMPR", derivedSecondary.impr, secondary?.impr],
      ["MOV", derivedSecondary.mov, secondary?.mov],
      ["ATK", derivedSecondary.atk, secondary?.atk],
      ["DMG", derivedSecondary.dmg, secondary?.dmg],
    ]
      .filter(([, , storedValue]) => storedValue !== undefined && storedValue !== null)
      .map(([label, value], index) => ({
        id: `${characterId}:secondary:${index}`,
        label: String(label),
        value: Number(value),
        position: index,
      }))

    const npcSecondary = npcSecondaryDefaults.map(([label, fallback], position) => ({
      id: `${characterId}:secondary:${position}`,
      label,
      value: customValues.get(label) ?? Number((secondary as any)?.[label.toLowerCase()] ?? fallback),
      position,
      inherited: Boolean(customByLabel.get(label)?.inherited),
    }))

    const secondaryDisplay: PublishedCharacterSummary["secondary"] =
      row.character_kind === "npc" ? npcSecondary : standardStats

    const ownPerks = (perkRowsByCharacter.get(characterId) ?? []) as any[]
    const ownSkills = ((skillRowsByCharacter.get(characterId) ?? []) as any[]).slice().sort((a, b) => Number(a.sort_order ?? 999999) - Number(b.sort_order ?? 999999))
    const ownItems = ((itemRowsByCharacter.get(characterId) ?? []) as any[]).slice().sort((a, b) => Number(a.sort_order ?? 999999) - Number(b.sort_order ?? 999999))
    const perks = ownPerks.map((entry) => String(perkDefinitionById.get(entry.perk_id)?.name ?? "Unknown perk"))
    const equipmentRows = ownItems.filter((entry) => entry.equipped !== false && Number(entry.quantity ?? 1) > 0)
    const equipment = equipmentRows.map((entry) => {
      const item = itemDefinitionById.get(String(entry.item_id))
      return String(entry.name_override?.trim() || item?.name || "Unknown item")
    })

    const characterData = {
      character: row,
      skills: ownSkills,
      skillModules: skillModuleRows.filter((entry: any) => ownSkills.some((skill) => skill.id === entry.character_skill_id)),
      skillRestrictions: skillRestrictionRows.filter((entry: any) => ownSkills.some((skill) => skill.id === entry.character_skill_id)),
      modules: moduleRowsByCharacter.get(characterId) ?? [],
      perks: ownPerks,
    } as unknown as CharacterFullData

    const regularSkillDetails: SkillWithModules[] = ownSkills.flatMap((entry) => {
      const definition = skillDefinitionById.get(String(entry.base_skill_id))
      if (!definition) return []
      const built = buildCharacterSkillView({ characterSkillId: String(entry.id), definition, data: characterData, modulesById })
      return [{ ...built, name: String(entry.name_override?.trim() || built.name) }]
    })

    const ownedPerkDefinitions = perkDefinitions.filter((perk) => ownPerks.some((entry) => entry.perk_id === perk.id))
    const restrictionDefinitions = perkDefinitions.filter((perk) => perk.perk_type === "Restricción").map((perk) => ({
      id: perk.id, created_by: perk.created_by, creator_tag: perk.creator_tag, name: perk.name,
      description: perk.description, slots_bonus: perk.slots_bonus ?? 0, ep_cost: 0, no_passive: false,
    }))

    const perkGranted = buildPerkGrantedSkills({
      data: characterData,
      perks: [...ownedPerkDefinitions, ...perkDefinitions.filter((perk) => perk.perk_type === "Restricción")],
      perkModuleRows: (perkModuleRowsByCharacter.get(characterId) ?? []) as any,
      modulesById,
      restrictionDefinitions,
    }).map((entry) => entry.skill)

    const itemSkillDetails: SkillWithModules[] = equipmentRows.flatMap((entry) => {
      const item = itemDefinitionById.get(String(entry.item_id))
      if (!item || item.item_type === "component") return []
      const itemName = String(entry.name_override?.trim() || item.name)
      return (item.skills ?? []).map((skill) => ({ ...skill, name: `${itemName} - ${skill.name}` }))
    })

    const skillDetails = [...perkGranted, ...regularSkillDetails, ...itemSkillDetails]
    const skills = skillDetails.map((skill) => skill.name)

    // NPCs retain their individually configured secondary values.
    // Regular characters display permanent Laboratory-upgraded maxima.
    const hpMaximum = row.character_kind === "npc"
      ? (customValues.get("HP") ?? Number(secondary?.hp ?? 24))
      : derivedSecondary.hp
    const epMaximum = row.character_kind === "npc"
      ? (customValues.get("EP") ?? Number(secondary?.ep ?? 8))
      : derivedSecondary.ep

    const hpCurrent = row.character_kind === "npc" ? hpMaximum : Number(secondary?.current_hp ?? hpMaximum)
    const epCurrent = row.character_kind === "npc" ? epMaximum : Number(secondary?.current_ep ?? epMaximum)

    return {
      id: characterId,
      name: String(row.name ?? "Untitled"),
      description: String(row.description ?? ""),
      image_url: row.image_url ?? null,
      character_kind: row.character_kind === "npc" ? "npc" : "character",
      created_by: String(row.created_by ?? ""),
      creator_tag: row.creator_tag ? String(row.creator_tag) : null,
      status: String(row.status ?? "active"),
      tags: Array.isArray(row.tags) ? row.tags : [],
      inherit_stats: Boolean(row.npc_inherit_stats),
      inherit_skills: Boolean(row.npc_inherit_skills),
      primary: {
        mig_dice: primaryValues.mig,
        dex_dice: primaryValues.dex,
        wlp_dice: primaryValues.wlp,
        int_dice: primaryValues.int,
        stl_dice: primaryValues.stl,
      },
      secondary: secondaryDisplay,
      perks,
      skills,
      skillDetails,
      resources: { hpCurrent, hpMaximum, epCurrent, epMaximum },
      equipment,
    }
  })
}

function groupRows(rows: any[]): Map<string, any[]> {
  const groups = new Map<string, any[]>()
  for (const row of rows) {
    const key = String(row.character_id)
    const entries = groups.get(key) ?? []
    entries.push(row)
    groups.set(key, entries)
  }
  return groups
}

export async function fetchPublishedCharacterSummaries(kind: "character" | "npc", creatorId?: string): Promise<PublishedCharacterSummary[]> {
  let query = supabase.from("characters").select("*")
    .eq("status", "active")
    .eq("character_kind", kind)
    .order("name", { ascending: true })
  if (creatorId) query = query.eq("created_by", creatorId)
  const { data, error } = await query
  if (error) throw error
  return buildSummaries(data ?? [])
}

export async function fetchPublishedInvocationNpc(npcId: string): Promise<PublishedCharacterSummary | null> {
  const { data, error } = await supabase.from("characters").select("*")
    .eq("id", npcId).eq("status", "active").eq("character_kind", "npc").contains("tags", ["Invocation"]).maybeSingle()
  if (error) throw error
  if (!data) return null
  return (await buildSummaries([data]))[0] ?? null
}

export interface NpcEditorRecord {
  id: string
  name: string
  description: string
  image_url: string
  tags: string[]
  published: boolean
  inheritStats: boolean
  inheritSkills: boolean
  primary: NpcEditorPayload["primary"]
  secondary: NpcEditorPayload["secondary"]
  perkIds: string[]
  skillIds: string[]
  itemIds: string[]
}

export async function fetchNpcEditorRecord(npcId: string, userId: string): Promise<NpcEditorRecord> {
  const { data: row, error } = await supabase.from("characters").select("*")
    .eq("id", npcId).eq("user_id", userId).eq("character_kind", "npc").single()
  if (error) throw error
  const [statsRows, standardSecondaryRows, customRows, perkRows, skillRows, itemRows] = await Promise.all([
    selectCharacterRows<any>("character_stats", npcId),
    selectCharacterRows<any>("character_secondary_stats", npcId),
    selectCharacterRows<any>("npc_secondary_stats", npcId),
    selectCharacterRows<any>("character_perks", npcId),
    selectCharacterRows<any>("character_skills", npcId),
    selectCharacterRows<any>("character_items", npcId),
  ])
  const stats = statsRows[0] ?? {}
  const standardSecondary = standardSecondaryRows[0] ?? {}
  const customByLabel = new Map(customRows.map((entry: any) => [String(entry.label ?? "").trim().toUpperCase(), entry]))
  const secondaryDefaults: Array<[string, keyof typeof standardSecondary, number]> = [
    ["HP", "hp", 24], ["EP", "ep", 8], ["DF", "df", 8], ["DM", "dm", 8],
    ["IMPR", "impr", 1], ["MOV", "mov", 8], ["ATK", "atk", 0], ["DMG", "dmg", 0],
  ]
  return {
    id: npcId,
    name: String(row.name ?? ""),
    description: String(row.description ?? ""),
    image_url: String(row.image_url ?? ""),
    tags: Array.isArray(row.tags) ? row.tags : [],
    published: row.status === "active",
    inheritStats: Boolean(row.npc_inherit_stats),
    inheritSkills: Boolean(row.npc_inherit_skills),
    primary: {
      mig: Number(stats.mig_dice ?? 8), dex: Number(stats.dex_dice ?? 8),
      wlp: Number(stats.wlp_dice ?? 8), int: Number(stats.int_dice ?? 8), stl: Number(stats.stl_dice ?? 8),
    },
    secondary: secondaryDefaults.map(([label, column, fallback], position) => {
      const custom = customByLabel.get(label) as any
      return {
        id: String(custom?.id ?? crypto.randomUUID()),
        label,
        value: Number(custom?.value ?? standardSecondary[column] ?? fallback),
        position,
        inherited: Boolean(custom?.inherited),
      }
    }),
    perkIds: perkRows.map((entry: any) => String(entry.perk_id)),
    skillIds: skillRows.map((entry: any) => String(entry.base_skill_id)),
    itemIds: itemRows.filter((entry: any) => entry.equipped !== false).map((entry: any) => String(entry.item_id)),
  }
}

export async function fetchOwnedNpcSummaries(userId: string): Promise<PublishedCharacterSummary[]> {
  const { data, error } = await supabase.from("characters").select("*")
    .eq("user_id", userId)
    .eq("character_kind", "npc")
    .order("updated_at", { ascending: false })
  if (error) throw error
  return buildSummaries(data ?? [])
}

export async function saveNpcRecord(userId: string, email: string | null, payload: NpcEditorPayload): Promise<string> {
  const id = payload.id ?? crypto.randomUUID()
  const now = new Date().toISOString()
  const characterRecord = {
    id,
    user_id: userId,
    created_by: userId,
    creator_tag: email,
    content_type: "character",
    character_kind: "npc",
    skill_order: [],
    name: payload.name.trim(),
    description: payload.description.trim(),
    image_url: payload.image_url.trim() || null,
    tags: [...new Set(payload.tags.map((tag) => tag.trim()).filter(Boolean))],
    character_notes: "",
    npc_inherit_stats: payload.inheritStats,
    npc_inherit_skills: payload.inheritSkills,
    alignments: ["neutral"],
    status: payload.published ? "active" : "hidden",
    updated_at: now,
    ...(payload.id ? {} : { created_at: now }),
  }
  const { error: characterError } = await supabase.from("characters").upsert(characterRecord)
  if (characterError) throw characterError

  const primary: CharacterStats = {
    character_id: id,
    mig_dice: payload.primary.mig, mig_temp: 0,
    dex_dice: payload.primary.dex, dex_temp: 0,
    wlp_dice: payload.primary.wlp, wlp_temp: 0,
    int_dice: payload.primary.int, int_temp: 0,
    stl_dice: payload.primary.stl, stl_temp: 0,
  }
  const values = new Map(payload.secondary.map((entry) => [entry.label.trim().toUpperCase(), Number(entry.value) || 0]))
  const get = (key: string, fallback: number) => values.get(key) ?? fallback
  const secondary: CharacterSecondaryStats = {
    character_id: id,
    hp: get("HP", 24), hp_temp: 0, current_hp: get("HP", 24),
    ep: get("EP", 8), ep_temp: 0, current_ep: get("EP", 8),
    df: get("DF", 8), df_temp: 0, dm: get("DM", 8), dm_temp: 0,
    impr: get("IMPR", 1), impr_temp: 0, mov: get("MOV", 8), mov_temp: 0,
    atk: get("ATK", 0), atk_temp: 0, dmg: get("DMG", 0), dmg_temp: 0,
    equip: get("EQUIP", 2), equip_temp: 0, jobs_temp: 0, cg: 0, sp: 0,
  }
  const statsError = await supabase.from("character_stats").upsert(primary)
  if (statsError.error) throw statsError.error
  const secondaryError = await supabase.from("character_secondary_stats").upsert(secondary)
  if (secondaryError.error) throw secondaryError.error

  const childDeletes = await Promise.all([
    supabase.from("npc_secondary_stats").delete().eq("character_id", id),
    supabase.from("character_perks").delete().eq("character_id", id),
    supabase.from("character_skills").delete().eq("character_id", id),
    supabase.from("character_items").delete().eq("character_id", id),
  ])
  const deleteError = childDeletes.find((result) => result.error)?.error
  if (deleteError) throw deleteError

  const customRows = payload.secondary.map((entry, position) => ({
    id: entry.id || crypto.randomUUID(), character_id: id,
    label: entry.label.trim(), value: Number(entry.value) || 0, position, inherited: Boolean(entry.inherited),
  })).filter((entry) => entry.label)
  if (customRows.length) {
    const result = await supabase.from("npc_secondary_stats").insert(customRows)
    if (result.error) throw result.error
  }
  if (payload.perkIds.length) {
    const result = await supabase.from("character_perks").insert(payload.perkIds.map((perkId) => ({ id: crypto.randomUUID(), character_id: id, perk_id: perkId })))
    if (result.error) throw result.error
  }
  if (payload.skillIds.length) {
    const result = await supabase.from("character_skills").insert(payload.skillIds.map((skillId, index) => ({ id: crypto.randomUUID(), character_id: id, base_skill_id: skillId, sort_order: index, created_at: now })))
    if (result.error) throw result.error
  }
  if (payload.itemIds.length) {
    const result = await supabase.from("character_items").insert(payload.itemIds.map((itemId) => ({ id: crypto.randomUUID(), character_id: id, item_id: itemId, quantity: 1, equipped: true })))
    if (result.error) throw result.error
  }
  return id
}

async function selectCharacterRows<T>(table: string, characterId: string): Promise<T[]> {
  const { data, error } = await (supabase.from(table) as any).select("*").eq("character_id", characterId)
  if (error) throw error
  return (data ?? []) as T[]
}

/** Import a published character as a private, independently editable roster copy. */
export async function importPublishedCharacter(characterId: string, userId: string): Promise<string> {
  const { data: source, error } = await supabase.from("characters").select("*")
    .eq("id", characterId).eq("status", "active").eq("character_kind", "character").single()
  if (error) throw error
  if (!source) throw new Error("This character is no longer available in the public catalog.")

  const [stats, secondary, skills, modules, progress, unlockedCores, items, jobs, perks, archetypes, modifiers, perkModules] = await Promise.all([
    selectCharacterRows<any>("character_stats", characterId),
    selectCharacterRows<any>("character_secondary_stats", characterId),
    selectCharacterRows<any>("character_skills", characterId),
    selectCharacterRows<any>("character_modules", characterId),
    selectCharacterRows<any>("character_constellation_progress", characterId),
    selectCharacterRows<any>("character_unlocked_cores", characterId),
    selectCharacterRows<any>("character_items", characterId),
    selectCharacterRows<any>("character_jobs", characterId),
    selectCharacterRows<any>("character_perks", characterId),
    selectCharacterRows<any>("character_archetypes", characterId),
    selectCharacterRows<any>("stat_modifiers", characterId),
    selectCharacterRows<any>("character_perk_modules", characterId),
  ])
  const skillIds = skills.map((row) => row.id)
  const [skillModules, skillRestrictions] = skillIds.length ? await Promise.all([
    (supabase.from("character_skill_modules") as any).select("*").in("character_skill_id", skillIds),
    (supabase.from("character_skill_restrictions") as any).select("*").in("character_skill_id", skillIds),
  ]).then(([a, b]) => {
    if (a.error) throw a.error
    if (b.error) throw b.error
    return [a.data ?? [], b.data ?? []]
  }) : [[], []]

  const newId = crypto.randomUUID()
  const skillIdMap = new Map<string, string>(skills.map((row) => [row.id, crypto.randomUUID()]))
  const moduleIdMap = new Map<string, string>(modules.map((row) => [row.id, crypto.randomUUID()]))
  const perkIdMap = new Map<string, string>(perks.map((row) => [row.id, crypto.randomUUID()]))
  const newCharacter: LocalContent<Character> = markDirty({
    ...source,
    id: newId,
    user_id: userId,
    created_by: userId,
    creator_tag: source.creator_tag ?? null,
    contentType: "character",
    characterNotes: source.character_notes ?? "",
    character_kind: "character",
    status: "hidden",
    group_id: null,
    roster_order: Date.now(),
    skill_order: [],
  }) as any
  const remap = (rows: any[], map: Map<string, string>, extra: Record<string, unknown> = {}) => rows.map((row) => markDirty({
    ...row,
    ...extra,
    id: map.get(row.id) ?? crypto.randomUUID(),
    character_id: newId,
  }))
  const newStats = stats.map((row) => markDirty({ ...row, character_id: newId }))
  const newSecondary = secondary.map((row) => markDirty({ ...row, character_id: newId }))
  const newSkills = remap(skills, skillIdMap)
  const newModules = remap(modules, moduleIdMap)
  const newItems = remap(items, new Map(items.map((row) => [row.id, crypto.randomUUID()])))
  const newJobs = remap(jobs, new Map(jobs.map((row) => [row.id, crypto.randomUUID()])))
  const newPerks = remap(perks, perkIdMap)
  const newArchetypes = remap(archetypes, new Map(archetypes.map((row) => [row.id, crypto.randomUUID()])))
  const newProgress = remap(progress, new Map(progress.map((row) => [row.id, crypto.randomUUID()])))
  const newUnlocked = remap(unlockedCores, new Map(unlockedCores.map((row) => [row.id, crypto.randomUUID()])))
  const newModifiers = remap(modifiers, new Map(modifiers.map((row) => [row.id, crypto.randomUUID()])))
  const newSkillModules = skillModules.map((row: any) => markDirty({ ...row, id: crypto.randomUUID(), character_skill_id: skillIdMap.get(row.character_skill_id)! }))
  const newSkillRestrictions = skillRestrictions.map((row: any) => markDirty({ ...row, id: crypto.randomUUID(), character_skill_id: skillIdMap.get(row.character_skill_id)! }))
  const newPerkModules = perkModules.map((row: any) => markDirty({
    ...row,
    id: crypto.randomUUID(),
    character_id: newId,
    character_perk_id: perkIdMap.get(row.character_perk_id) ?? row.character_perk_id,
    character_module_id: row.character_module_id ? moduleIdMap.get(row.character_module_id) ?? null : null,
  }))

  await db.transaction("rw", [
    db.characters, db.character_stats, db.character_secondary_stats, db.character_skills,
    db.character_skill_modules, db.character_skill_restrictions, db.character_modules,
    db.character_constellation_progress, db.character_unlocked_cores, db.character_items,
    db.character_jobs, db.character_perks, db.character_archetypes, db.stat_modifiers,
    db.character_perk_modules,
  ], async () => {
    await db.characters.add(newCharacter)
    if (newStats.length) await db.character_stats.bulkPut(newStats as any)
    if (newSecondary.length) await db.character_secondary_stats.bulkPut(newSecondary as any)
    if (newSkills.length) await db.character_skills.bulkPut(newSkills as any)
    if (newSkillModules.length) await db.character_skill_modules.bulkPut(newSkillModules as any)
    if (newSkillRestrictions.length) await db.character_skill_restrictions.bulkPut(newSkillRestrictions as any)
    if (newModules.length) await db.character_modules.bulkPut(newModules as any)
    if (newProgress.length) await db.character_constellation_progress.bulkPut(newProgress as any)
    if (newUnlocked.length) await db.character_unlocked_cores.bulkPut(newUnlocked as any)
    if (newItems.length) await db.character_items.bulkPut(newItems as any)
    if (newJobs.length) await db.character_jobs.bulkPut(newJobs as any)
    if (newPerks.length) await db.character_perks.bulkPut(newPerks as any)
    if (newArchetypes.length) await db.character_archetypes.bulkPut(newArchetypes as any)
    if (newModifiers.length) await db.stat_modifiers.bulkPut(newModifiers as any)
    if (newPerkModules.length) await db.character_perk_modules.bulkPut(newPerkModules as any)
  })
  return newId
}
