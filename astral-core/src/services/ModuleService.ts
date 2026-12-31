import { supabase } from "../db/Supabase"
import { db } from "../db/Dexie"
import type { Module, ModuleVariantOverrides } from "../types/Types"
import { moduleWithVariantRows } from "./moduleVariants"

const CACHE_KEY = "astral_modules_canonical_v5"
const CACHE_TTL = 10 * 60 * 1000

function mapModuleRow(row: any): Module & { sync_status: "synced"; updated_at: string } {
  const { content_type, ...rest } = row
  return {
    ...rest,
    contentType: content_type ?? "module",
    variants: [],
    sync_status: "synced",
    updated_at: row.updated_at ?? new Date().toISOString(),
  }
}

async function attachVariants(modules: Module[]): Promise<Module[]> {
  if (!modules.length) return []
  const ids = modules.map((module) => module.id)
  const supabaseClient = supabase as any
  const [catalogVariants, itemVariants] = await Promise.all([
    supabaseClient.from("module_variants")
      .select("module_id,catalog_id,overrides,extra_tags,removed_tags,updated_at")
      .in("module_id", ids),
    supabaseClient.from("module_item_variants")
      .select("module_id,overrides,extra_tags,removed_tags,updated_at")
      .in("module_id", ids),
  ])
  if (catalogVariants.error) throw new Error(`Could not load module constellation overlays. ${catalogVariants.error.message}`)
  if (itemVariants.error) throw new Error(`Could not load item-only module overlays. Run the item-only module variant migration first. ${itemVariants.error.message}`)

  const grouped = new Map<string, any[]>()
  for (const row of catalogVariants.data ?? []) {
    const list = grouped.get(row.module_id) ?? []
    list.push(row)
    grouped.set(row.module_id, list)
  }
  const itemByModule = new Map<string, any>()
  for (const row of itemVariants.data ?? []) itemByModule.set(row.module_id, row)
  return modules.map((module) => moduleWithVariantRows(
    module,
    grouped.get(module.id) ?? [],
    itemByModule.get(module.id) ?? null,
  ))
}

export async function fetchModules(): Promise<Module[]> {
  const last = Number(localStorage.getItem(CACHE_KEY) || 0)
  const now = Date.now()
  if (now - last < CACHE_TTL) {
    const cached = await db.modules.toArray()
    if (cached.length > 0 && cached.every((row: any) => Array.isArray(row.variants))) {
      return cached as unknown as Module[]
    }
  }
  const { data, error } = await supabase.from("modules").select("*").eq("status", "active").order("name", { ascending: true })
  if (error) {
    console.error("Failed to fetch modules", error)
    const cached = await db.modules.toArray()
    return cached as unknown as Module[]
  }
  const modules = await attachVariants((data ?? []).map(mapModuleRow))
  await db.modules.clear()
  if (modules.length) await db.modules.bulkPut(modules as any[])
  localStorage.setItem(CACHE_KEY, String(now))
  return modules
}

const modulesByIdsInFlight = new Map<string, Promise<Module[]>>()

/** Resolves owned definitions by canonical base ID, bypassing stale pre-normalization cache entries. */
export function fetchModulesByIds(ids: string[], requireCompleteCacheOnError = false): Promise<Module[]> {
  const uniqueIds = [...new Set(ids.filter(Boolean))].sort()
  if (!uniqueIds.length) return Promise.resolve([])
  const cacheKey = `${requireCompleteCacheOnError ? "strict" : "normal"}:${uniqueIds.join("|")}`
  const active = modulesByIdsInFlight.get(cacheKey)
  if (active) return active

  const request = (async () => {
    const { data, error } = await supabase.from("modules").select("*").in("id", uniqueIds)
    if (error) {
      console.error("Failed to resolve owned module definitions", error)
      const cached = await db.modules.where("id").anyOf(uniqueIds).toArray()
      // Reward reconciliation must distinguish genuinely deleted IDs (a successful
      // query returning fewer rows) from an unavailable server and an incomplete cache.
      if (requireCompleteCacheOnError && cached.length !== uniqueIds.length) {
        throw new Error(`Could not verify all ${uniqueIds.length} starting module reward(s) because the module catalog is unavailable.`)
      }
      return cached as unknown as Module[]
    }
    const modules = await attachVariants((data ?? []).map(mapModuleRow))
    if (modules.length) await db.modules.bulkPut(modules as any[])
    return modules
  })().finally(() => {
    if (modulesByIdsInFlight.get(cacheKey) === request) modulesByIdsInFlight.delete(cacheKey)
  })

  modulesByIdsInFlight.set(cacheKey, request)
  return request
}

export async function fetchUserModules(userId: string): Promise<Module[]> {
  const { data, error } = await supabase.from("modules").select("*").eq("created_by", userId).order("name", { ascending: true })
  if (error) { console.error("Failed to fetch user modules", error); return [] }
  return attachVariants((data ?? []).map(mapModuleRow))
}

async function ensureCatalogMembership(moduleId: string, catalogId: string): Promise<void> {
  const { data, error } = await supabase.from("catalogs").select("id,modules").eq("id", catalogId).maybeSingle()
  if (error) throw error
  if (!data) throw new Error("The selected constellation could not be found.")
  const modules: string[] = data.modules ?? []
  if (modules.includes(moduleId)) return
  const { error: updateError } = await supabase.from("catalogs").update({ modules: [...modules, moduleId] }).eq("id", catalogId)
  if (updateError) throw updateError
}

/** The Abyssal constellation is a mirror membership, not a duplicate module row. */
async function ensureAbyssalMembership(moduleId: string): Promise<void> {
  const { data, error } = await supabase.from("catalogs").select("id,modules").eq("is_central", true)
  if (error) throw error
  for (const catalog of data ?? []) await ensureCatalogMembership(moduleId, catalog.id)
}

export interface SaveModulePayload {
  id: string
  created_by: string
  creator_tag?: string | null
  name: string
  description: string
  tags: string[]
  tier: number
  module_type: string
  icon: string
  icon_tint: boolean
  cost_tag?: string | null
  cost_value?: string | null
  range_type?: string | null
  range_value?: string | number | null
  duration?: string | null
  element?: string | null
  timing?: string | null
  status?: "active" | "hidden"
  /** Origin membership; it adds a catalog link but never changes/removes other links. */
  catalog_id?: string | null
  invocation_npc_id?: string | null
}

export async function saveModule(payload: SaveModulePayload): Promise<void> {
  const { error } = await supabase.from("modules").upsert({
    id: payload.id,
    created_by: payload.created_by,
    creator_tag: payload.creator_tag ?? null,
    name: payload.name,
    description: payload.description,
    content_type: "module",
    tags: payload.tags,
    tier: payload.tier,
    module_type: payload.module_type,
    icon: payload.icon,
    icon_tint: payload.icon_tint,
    cost_tag: payload.cost_tag ?? null,
    cost_value: payload.cost_value ?? null,
    range_type: payload.range_type ?? null,
    range_value: payload.range_value ?? null,
    duration: payload.duration ?? null,
    element: payload.element ?? null,
    timing: payload.timing ?? null,
    status: payload.status ?? "active",
    origin_catalog_id: payload.catalog_id ?? null,
    invocation_npc_id: payload.invocation_npc_id ?? null,
    updated_at: new Date().toISOString(),
  })
  if (error) throw error
  if (payload.catalog_id) await ensureCatalogMembership(payload.id, payload.catalog_id)
  await ensureAbyssalMembership(payload.id)
  localStorage.removeItem(CACHE_KEY)
  localStorage.removeItem("astral_catalogs_last_fetch")
  await db.modules.delete(payload.id).catch(() => undefined)
}

export async function saveModuleVariant(input: {
  module_id: string
  catalog_id: string
  overrides: ModuleVariantOverrides
  extra_tags: string[]
  removed_tags: string[]
}): Promise<boolean> {
  const isEmptyOverlay = Object.keys(input.overrides).length === 0
    && input.extra_tags.length === 0
    && input.removed_tags.length === 0

  if (isEmptyOverlay) {
    // The catalog membership itself links the base module. Empty overlays are
    // deliberately not persisted; if a prior override was cleared, remove it.
    const { error } = await supabase.from("module_variants").delete()
      .eq("module_id", input.module_id).eq("catalog_id", input.catalog_id)
    if (error) throw error
  } else {
    const { error } = await supabase.from("module_variants").upsert({
      module_id: input.module_id,
      catalog_id: input.catalog_id,
      overrides: input.overrides,
      extra_tags: input.extra_tags,
      removed_tags: input.removed_tags,
      updated_at: new Date().toISOString(),
    }, { onConflict: "module_id,catalog_id" })
    if (error) throw error
  }

  await ensureCatalogMembership(input.module_id, input.catalog_id)
  await ensureAbyssalMembership(input.module_id)
  localStorage.removeItem(CACHE_KEY)
  localStorage.removeItem("astral_catalogs_last_fetch")
  await db.modules.delete(input.module_id).catch(() => undefined)
  return !isEmptyOverlay
}


export async function saveModuleItemVariant(input: {
  module_id: string
  overrides: ModuleVariantOverrides
  extra_tags: string[]
  removed_tags: string[]
}): Promise<boolean> {
  const isEmptyOverlay = Object.keys(input.overrides).length === 0
    && input.extra_tags.length === 0
    && input.removed_tags.length === 0
  const supabaseClient = supabase as any

  if (isEmptyOverlay) {
    const { error } = await supabaseClient.from("module_item_variants").delete().eq("module_id", input.module_id)
    if (error) throw error
  } else {
    const { error } = await supabaseClient.from("module_item_variants").upsert({
      module_id: input.module_id,
      overrides: input.overrides,
      extra_tags: input.extra_tags,
      removed_tags: input.removed_tags,
      updated_at: new Date().toISOString(),
    }, { onConflict: "module_id" })
    if (error) throw error
  }

  localStorage.removeItem(CACHE_KEY)
  await db.modules.delete(input.module_id).catch(() => undefined)
  return !isEmptyOverlay
}

export async function deleteModuleItemVariant(moduleId: string): Promise<void> {
  const supabaseClient = supabase as any
  const { error } = await supabaseClient.from("module_item_variants").delete().eq("module_id", moduleId)
  if (error) throw error
  localStorage.removeItem(CACHE_KEY)
  await db.modules.delete(moduleId).catch(() => undefined)
}

export async function deleteModuleVariant(moduleId: string, catalogId: string): Promise<void> {
  const { error } = await supabase.from("module_variants").delete().eq("module_id", moduleId).eq("catalog_id", catalogId)
  if (error) throw error
  localStorage.removeItem(CACHE_KEY)
  await db.modules.delete(moduleId).catch(() => undefined)
}

export async function deleteModule(id: string): Promise<void> {
  const { data: catalogs, error: catalogError } = await supabase.from("catalogs").select("id,modules")
  if (catalogError) throw catalogError
  for (const catalog of catalogs ?? []) {
    const modules: string[] = catalog.modules ?? []
    if (!modules.includes(id)) continue
    const { error } = await supabase.from("catalogs").update({ modules: modules.filter((moduleId) => moduleId !== id) }).eq("id", catalog.id)
    if (error) throw error
  }
  const { error } = await supabase.from("modules").delete().eq("id", id)
  if (error) throw error
  await db.modules.delete(id)
  localStorage.removeItem(CACHE_KEY)
  localStorage.removeItem("astral_catalogs_last_fetch")
}
