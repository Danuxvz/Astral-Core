import { supabase } from "../db/Supabase"
import { db } from "../db/Dexie"
import type {
  Item,
  ItemPassiveEffect,
  ItemType,
  Module,
  SkillWithModules,
} from "../types/Types"
import { fetchModules } from "./ModuleService"
import { fetchAllSkillsFull } from "./SkillService"

const CACHE_KEY = "astral_items_last_fetch"
const CACHE_TTL = import.meta.env.DEV ? 5_000 : 10 * 60 * 1000

interface ItemPassiveEffectRow extends ItemPassiveEffect {
  item_id: string
  position: number
}

interface ItemSkillRow {
  item_id: string
  skill_id: string
  position: number
}

interface ItemModuleRow {
  item_id: string
  module_id: string
  position: number
}

function parseLegacyPassiveEffect(row: any): ItemPassiveEffect[] {
  if (typeof row.passive_effects === "string" && row.passive_effects.trim()) {
    return [{
      id: "legacy-passive-effect",
      title: "Efecto pasivo",
      description: row.passive_effects,
    }]
  }
  return []
}

function mapItemRow(
  row: any,
  passiveEffects: ItemPassiveEffect[],
  skillIds: string[],
  moduleIds: string[],
  skillById: Record<string, SkillWithModules>,
  moduleById: Record<string, Module>
): Item {
  const resolvedPassiveEffects = passiveEffects.length > 0
    ? passiveEffects
    : parseLegacyPassiveEffect(row)
  const resolvedSkillIds = skillIds.length > 0
    ? skillIds
    : row.skill_id
      ? [String(row.skill_id)]
      : []

  return {
    ...row,
    contentType: row.content_type ?? "item",
    item_type: (row.item_type ?? "equipment") as ItemType,
    icon: row.icon ?? "",
    passive_effects_data: resolvedPassiveEffects,
    skill_ids: resolvedSkillIds,
    module_ids: moduleIds,
    skills: resolvedSkillIds
      .map((id) => skillById[id])
      .filter((skill): skill is SkillWithModules => Boolean(skill)),
    modules: moduleIds
      .map((id) => moduleById[id])
      .filter((module): module is Module => Boolean(module)),
  } as Item
}

async function hydrateItems(rows: any[]): Promise<Item[]> {
  if (rows.length === 0) return []

  const itemIds = rows.map((row) => String(row.id))
  const [passiveEffectsRes, itemSkillsRes, itemModulesRes, skills, modules] = await Promise.all([
    supabase
      .from("item_passive_effects")
      .select("id, item_id, title, description, position")
      .in("item_id", itemIds)
      .order("position", { ascending: true }),
    supabase
      .from("item_skills")
      .select("item_id, skill_id, position")
      .in("item_id", itemIds)
      .order("position", { ascending: true }),
    supabase
      .from("item_modules")
      .select("item_id, module_id, position")
      .in("item_id", itemIds)
      .order("position", { ascending: true }),
    fetchAllSkillsFull(),
    fetchModules(),
  ])

  if (passiveEffectsRes.error) throw passiveEffectsRes.error
  if (itemSkillsRes.error) throw itemSkillsRes.error
  if (itemModulesRes.error) throw itemModulesRes.error

  const passiveByItem: Record<string, ItemPassiveEffect[]> = {}
  for (const effect of (passiveEffectsRes.data ?? []) as ItemPassiveEffectRow[]) {
    if (!passiveByItem[effect.item_id]) passiveByItem[effect.item_id] = []
    passiveByItem[effect.item_id].push({
      id: effect.id,
      title: effect.title,
      description: effect.description,
    })
  }

  const skillsByItem: Record<string, string[]> = {}
  for (const link of (itemSkillsRes.data ?? []) as ItemSkillRow[]) {
    if (!skillsByItem[link.item_id]) skillsByItem[link.item_id] = []
    skillsByItem[link.item_id].push(link.skill_id)
  }

  const modulesByItem: Record<string, string[]> = {}
  for (const link of (itemModulesRes.data ?? []) as ItemModuleRow[]) {
    if (!modulesByItem[link.item_id]) modulesByItem[link.item_id] = []
    modulesByItem[link.item_id].push(link.module_id)
  }

  const skillById: Record<string, SkillWithModules> = {}
  const moduleById: Record<string, Module> = {}
  for (const skill of skills) skillById[skill.id] = skill
  for (const module of modules) moduleById[module.id] = module

  return rows.map((row) => mapItemRow(
    row,
    passiveByItem[row.id] ?? [],
    skillsByItem[row.id] ?? [],
    modulesByItem[row.id] ?? [],
    skillById,
    moduleById
  ))
}

export async function fetchItems(): Promise<Item[]> {
  const last = Number(localStorage.getItem(CACHE_KEY) || 0)
  const now = Date.now()
  if (now - last < CACHE_TTL) {
    const cached = await db.items.toArray()
    if (cached.length > 0) return cached as unknown as Item[]
  }

  const { data, error } = await supabase
    .from("items")
    .select("*")
    .eq("status", "active")
    .order("name", { ascending: true })

  if (error) {
    console.error("Failed to fetch items", error)
    const cached = await db.items.toArray()
    return cached as unknown as Item[]
  }

  const items = await hydrateItems(data ?? [])
  await db.items.clear()
  if (items.length > 0) await db.items.bulkPut(items as any[])
  localStorage.setItem(CACHE_KEY, String(now))
  return items
}

/** Fetches only the requested items and their passive effects, avoiding the item catalogue. */
export async function fetchItemsByIds(ids: string[]): Promise<Item[]> {
  const uniqueIds = [...new Set(ids.filter(Boolean))]
  if (uniqueIds.length === 0) return []

  const cached = await db.items.where("id").anyOf(uniqueIds).toArray()
  const cachedIds = new Set(cached.map((item) => item.id))
  const missingIds = uniqueIds.filter((id) => !cachedIds.has(id))
  if (missingIds.length === 0) return cached as unknown as Item[]

  const [{ data, error }, effectsResult] = await Promise.all([
    supabase.from("items").select("*").in("id", missingIds),
    supabase
      .from("item_passive_effects")
      .select("id, item_id, title, description, position")
      .in("item_id", missingIds)
      .order("position", { ascending: true }),
  ])
  if (error) throw error
  if (effectsResult.error) throw effectsResult.error

  const effectsByItem: Record<string, ItemPassiveEffect[]> = {}
  for (const effect of (effectsResult.data ?? []) as ItemPassiveEffectRow[]) {
    if (!effectsByItem[effect.item_id]) effectsByItem[effect.item_id] = []
    effectsByItem[effect.item_id].push({ id: effect.id, title: effect.title, description: effect.description })
  }

  const resolved = (data ?? []).map((row) => mapItemRow(
    row,
    effectsByItem[row.id] ?? [],
    [],
    [],
    {},
    {},
  ))
  if (resolved.length > 0) await db.items.bulkPut(resolved as any[])
  return [...cached as unknown as Item[], ...resolved]
}

/** User's own items — includes hidden rows and bypasses the public catalog cache. */
export async function fetchUserItems(userId: string): Promise<Item[]> {
  const { data, error } = await supabase
    .from("items")
    .select("*")
    .eq("created_by", userId)
    .order("name", { ascending: true })

  if (error) {
    console.error("Failed to fetch user items", error)
    throw error
  }

  return hydrateItems(data ?? [])
}

async function replaceItemRelations(payload: {
  id: string
  passive_effects_data: ItemPassiveEffect[]
  skill_ids: string[]
  module_ids: string[]
}): Promise<void> {
  const deletes = await Promise.all([
    supabase.from("item_passive_effects").delete().eq("item_id", payload.id),
    supabase.from("item_skills").delete().eq("item_id", payload.id),
    supabase.from("item_modules").delete().eq("item_id", payload.id),
  ])
  const deleteError = deletes.find((result) => result.error)?.error
  if (deleteError) throw deleteError

  const inserts = await Promise.all([
    payload.passive_effects_data.length > 0
      ? supabase.from("item_passive_effects").insert(
          payload.passive_effects_data.map((effect, position) => ({
            id: effect.id,
            item_id: payload.id,
            title: effect.title,
            description: effect.description,
            position,
          }))
        )
      : Promise.resolve({ error: null }),
    payload.skill_ids.length > 0
      ? supabase.from("item_skills").insert(
          payload.skill_ids.map((skillId, position) => ({
            item_id: payload.id,
            skill_id: skillId,
            position,
          }))
        )
      : Promise.resolve({ error: null }),
    payload.module_ids.length > 0
      ? supabase.from("item_modules").insert(
          payload.module_ids.map((moduleId, position) => ({
            item_id: payload.id,
            module_id: moduleId,
            position,
          }))
        )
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

  await replaceItemRelations(payload)
  localStorage.removeItem(CACHE_KEY)
}

export async function deleteItem(id: string): Promise<void> {
  const { error } = await supabase.from("items").delete().eq("id", id)
  if (error) throw error
  localStorage.removeItem(CACHE_KEY)
}
