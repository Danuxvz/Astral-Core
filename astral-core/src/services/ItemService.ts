import { supabase } from "../db/Supabase"
import { db } from "../db/Dexie"
import type {
  Item,
  ItemPassiveEffect,
  ItemStatModifier,
  ItemType,
  Module,
  SkillWithModules,
} from "../types/Types"
import { fetchModulesByIds } from "./ModuleService"
import { fetchSkillsByIdsFull } from "./SkillService"
import { resolveItemModuleVariant } from "./moduleVariants"

// Bump the key when a new item relation is introduced so stale local catalogs refresh.
const CACHE_KEY = "astral_items_last_fetch_v3"
const CACHE_TTL = import.meta.env.DEV ? 5_000 : 10 * 60 * 1000

interface ItemPassiveEffectRow extends ItemPassiveEffect { item_id: string; position: number }
interface ItemSkillRow { item_id: string; skill_id: string; position: number }
interface ItemModuleRow { item_id: string; module_id: string; position: number }
interface ItemStatModifierRow extends ItemStatModifier { item_id: string; position: number }

function parseLegacyPassiveEffect(row: any): ItemPassiveEffect[] {
  if (typeof row.passive_effects === "string" && row.passive_effects.trim()) {
    return [{ id: "legacy-passive-effect", title: "Passive effect", description: row.passive_effects }]
  }
  return []
}

function mapItemRow(
  row: any,
  passiveEffects: ItemPassiveEffect[],
  skillIds: string[],
  moduleIds: string[],
  statModifiers: ItemStatModifier[],
  skillById: Record<string, SkillWithModules>,
  moduleById: Record<string, Module>,
): Item {
  const resolvedPassiveEffects = passiveEffects.length > 0 ? passiveEffects : parseLegacyPassiveEffect(row)
  const resolvedSkillIds = skillIds.length > 0 ? skillIds : row.skill_id ? [String(row.skill_id)] : []
  const itemType = (row.item_type ?? "equipment") as ItemType
  return {
    ...row,
    contentType: row.content_type ?? "item",
    item_type: itemType,
    icon: row.icon ?? "",
    passive_effects_data: resolvedPassiveEffects,
    skill_ids: resolvedSkillIds,
    module_ids: moduleIds,
    stat_modifiers_data: statModifiers,
    skills: resolvedSkillIds.map((id) => skillById[id]).filter((skill): skill is SkillWithModules => Boolean(skill)),
    modules: moduleIds
      .map((id) => moduleById[id])
      .filter((module): module is Module => Boolean(module))
      .map((module) => itemType === "component" ? resolveItemModuleVariant(module) : module),
  } as Item
}

async function hydrateItems(rows: any[]): Promise<Item[]> {
  if (!rows.length) return []
  const ids = rows.map((row) => String(row.id))
  // Fetch just the item relations first. Character Manager usually resolves a
  // handful of equipped items; loading every active skill and module for one
  // item was an avoidable full-catalog download on every character open.
  const [effectsRes, skillsRes, modulesRes, statModifiersRes] = await Promise.all([
    supabase.from("item_passive_effects").select("id, item_id, title, description, position").in("item_id", ids).order("position", { ascending: true }),
    supabase.from("item_skills").select("item_id, skill_id, position").in("item_id", ids).order("position", { ascending: true }),
    supabase.from("item_modules").select("item_id, module_id, position").in("item_id", ids).order("position", { ascending: true }),
    supabase.from("item_stat_modifiers").select("id, item_id, stat, value, position").in("item_id", ids).order("position", { ascending: true }),
  ])
  for (const result of [effectsRes, skillsRes, modulesRes, statModifiersRes]) {
    if (result.error) throw result.error
  }

  const effectsByItem: Record<string, ItemPassiveEffect[]> = {}
  for (const row of (effectsRes.data ?? []) as ItemPassiveEffectRow[]) {
    ;(effectsByItem[row.item_id] ??= []).push({ id: row.id, title: row.title, description: row.description })
  }
  const skillIdsByItem: Record<string, string[]> = {}
  for (const row of (skillsRes.data ?? []) as ItemSkillRow[]) {
    ;(skillIdsByItem[row.item_id] ??= []).push(row.skill_id)
  }
  const moduleIdsByItem: Record<string, string[]> = {}
  for (const row of (modulesRes.data ?? []) as ItemModuleRow[]) {
    ;(moduleIdsByItem[row.item_id] ??= []).push(row.module_id)
  }
  const statModifiersByItem: Record<string, ItemStatModifier[]> = {}
  for (const row of (statModifiersRes.data ?? []) as ItemStatModifierRow[]) {
    ;(statModifiersByItem[row.item_id] ??= []).push({ id: row.id, stat: row.stat, value: Number(row.value) })
  }

  const referencedSkillIds = [...new Set([
    ...Object.values(skillIdsByItem).flat(),
    ...rows.map((row) => row.skill_id ? String(row.skill_id) : "").filter(Boolean),
  ])]
  const referencedModuleIds = [...new Set(Object.values(moduleIdsByItem).flat())]
  const [skills, modules] = await Promise.all([
    referencedSkillIds.length ? fetchSkillsByIdsFull(referencedSkillIds) : Promise.resolve([]),
    referencedModuleIds.length ? fetchModulesByIds(referencedModuleIds) : Promise.resolve([]),
  ])

  const skillById: Record<string, SkillWithModules> = {}
  const moduleById: Record<string, Module> = {}
  skills.forEach((skill) => { skillById[skill.id] = skill })
  modules.forEach((module) => { moduleById[module.id] = module })

  return rows.map((row) => mapItemRow(
    row,
    effectsByItem[row.id] ?? [],
    skillIdsByItem[row.id] ?? [],
    moduleIdsByItem[row.id] ?? [],
    statModifiersByItem[row.id] ?? [],
    skillById,
    moduleById,
  ))
}

export async function fetchItems(): Promise<Item[]> {
  const last = Number(localStorage.getItem(CACHE_KEY) || 0)
  const now = Date.now()
  if (now - last < CACHE_TTL) {
    const cached = await db.items.toArray()
    if (cached.length > 0) return cached as unknown as Item[]
  }
  const { data, error } = await supabase.from("items").select("*").eq("status", "active").order("name", { ascending: true })
  if (error) {
    console.error("Failed to fetch items", error)
    return await db.items.toArray() as unknown as Item[]
  }
  const items = await hydrateItems(data ?? [])
  await db.items.clear()
  if (items.length) await db.items.bulkPut(items as any[])
  localStorage.setItem(CACHE_KEY, String(now))
  return items
}

const itemsByIdsInFlight = new Map<string, Promise<Item[]>>()

/** Loads current item relations as well as the base rows; this avoids stale cached stat bonuses. */
export function fetchItemsByIds(ids: string[]): Promise<Item[]> {
  const uniqueIds = [...new Set(ids.filter(Boolean))].sort()
  if (!uniqueIds.length) return Promise.resolve([])
  const cacheKey = uniqueIds.join("|")
  const active = itemsByIdsInFlight.get(cacheKey)
  if (active) return active

  const request = (async () => {
    const cached = await db.items.where("id").anyOf(uniqueIds).toArray() as unknown as Item[]
    const { data, error } = await supabase.from("items").select("*").in("id", uniqueIds)
    if (error) {
      if (cached.length === uniqueIds.length) return cached
      throw error
    }
    const resolved = await hydrateItems(data ?? [])
    if (resolved.length) await db.items.bulkPut(resolved as any[])
    const byId = new Map(cached.map((item) => [item.id, item]))
    resolved.forEach((item) => byId.set(item.id, item))
    return uniqueIds.map((id) => byId.get(id)).filter((item): item is Item => Boolean(item))
  })().finally(() => {
    if (itemsByIdsInFlight.get(cacheKey) === request) itemsByIdsInFlight.delete(cacheKey)
  })

  itemsByIdsInFlight.set(cacheKey, request)
  return request
}

/** User's own items — includes hidden rows and bypasses the public catalog cache. */
export async function fetchUserItems(userId: string): Promise<Item[]> {
  const { data, error } = await supabase.from("items").select("*").eq("created_by", userId).order("name", { ascending: true })
  if (error) {
    console.error("Failed to fetch user items", error)
    throw error
  }
  const items = await hydrateItems(data ?? [])
  if (items.length) await db.items.bulkPut(items as any[])
  return items
}

async function replaceItemRelations(payload: {
  id: string
  passive_effects_data: ItemPassiveEffect[]
  skill_ids: string[]
  module_ids: string[]
  stat_modifiers_data: ItemStatModifier[]
}): Promise<void> {
  const deletes = await Promise.all([
    supabase.from("item_passive_effects").delete().eq("item_id", payload.id),
    supabase.from("item_skills").delete().eq("item_id", payload.id),
    supabase.from("item_modules").delete().eq("item_id", payload.id),
    supabase.from("item_stat_modifiers").delete().eq("item_id", payload.id),
  ])
  const deleteError = deletes.find((result) => result.error)?.error
  if (deleteError) throw deleteError

  const inserts = await Promise.all([
    payload.passive_effects_data.length
      ? supabase.from("item_passive_effects").insert(payload.passive_effects_data.map((effect, position) => ({ id: effect.id, item_id: payload.id, title: effect.title, description: effect.description, position })))
      : Promise.resolve({ error: null }),
    payload.skill_ids.length
      ? supabase.from("item_skills").insert(payload.skill_ids.map((skill_id, position) => ({ item_id: payload.id, skill_id, position })))
      : Promise.resolve({ error: null }),
    payload.module_ids.length
      ? supabase.from("item_modules").insert(payload.module_ids.map((module_id, position) => ({ item_id: payload.id, module_id, position })))
      : Promise.resolve({ error: null }),
    payload.stat_modifiers_data.length
      ? supabase.from("item_stat_modifiers").insert(payload.stat_modifiers_data.map((modifier, position) => ({ id: modifier.id, item_id: payload.id, stat: modifier.stat, value: modifier.value, position })))
      : Promise.resolve({ error: null }),
  ])
  const insertError = inserts.find((result) => result.error)?.error
  if (insertError) throw insertError
}

export async function saveItem(payload: {
  id: string
  created_by: string
  creator_tag?: string | null
  name: string
  description: string
  item_type: ItemType
  icon: string
  passive_effects_data: ItemPassiveEffect[]
  stat_modifiers_data: ItemStatModifier[]
  skill_ids: string[]
  module_ids: string[]
  status?: "active" | "hidden"
}): Promise<void> {
  const { error } = await supabase.from("items").upsert({
    id: payload.id,
    created_by: payload.created_by,
    creator_tag: payload.creator_tag ?? null,
    name: payload.name,
    description: payload.description,
    content_type: "item",
    item_type: payload.item_type,
    icon: payload.icon,
    passive_effects: null,
    skill_id: null,
    status: payload.status ?? "active",
    updated_at: new Date().toISOString(),
  })
  if (error) throw error

  await replaceItemRelations({
    ...payload,
    passive_effects_data: payload.item_type === "equipment" ? payload.passive_effects_data : [],
    stat_modifiers_data: payload.item_type === "equipment" ? payload.stat_modifiers_data : [],
    skill_ids: payload.item_type === "equipment" || payload.item_type === "consumable" ? payload.skill_ids : [],
    module_ids: payload.item_type === "component" ? payload.module_ids : [],
  })
  await db.items.delete(payload.id)
  localStorage.removeItem(CACHE_KEY)
}

export async function deleteItem(id: string): Promise<void> {
  const { error } = await supabase.from("items").delete().eq("id", id)
  if (error) throw error
  await db.items.delete(id)
  localStorage.removeItem(CACHE_KEY)
}
