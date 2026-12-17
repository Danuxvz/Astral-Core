import { supabase } from "../db/Supabase"
import { db } from "../db/Dexie"
import type { Module } from "../types/Types"

const CACHE_KEY = "astral_modules_last_fetch"
const CACHE_TTL = 10 * 60 * 1000

function mapModuleRow(
  row: any
): Module & { sync_status: "synced"; updated_at: string } {
  const { content_type, ...rest } = row
  return {
    ...rest,
    contentType: content_type ?? "module",
    sync_status: "synced",
    updated_at: row.updated_at ?? new Date().toISOString(),
  }
}

export async function fetchModules(): Promise<Module[]> {
  const last = Number(localStorage.getItem(CACHE_KEY) || 0)
  const now = Date.now()

  if (now - last < CACHE_TTL) {
    const cached = await db.modules.toArray()
    if (cached.length > 0) return cached as unknown as Module[]
  }

  const { data, error } = await supabase
    .from("modules")
    .select("*")
    .eq("status", "active")
    .order("name", { ascending: true })

  if (error) {
    console.error("Failed to fetch modules", error)
    const cached = await db.modules.toArray()
    return cached as unknown as Module[]
  }

  if (data) {
    const rows = data.map(mapModuleRow)
    await db.modules.clear()
    await db.modules.bulkPut(rows)
    localStorage.setItem(CACHE_KEY, String(now))
  }

  return (data ?? []).map(mapModuleRow) as Module[]
}

export async function fetchUserModules(userId: string): Promise<Module[]> {
  const { data, error } = await supabase
    .from("modules")
    .select("*")
    .eq("created_by", userId)
    .order("name", { ascending: true })

  if (error) {
    console.error("Failed to fetch user modules", error)
    return []
  }

  return (data ?? []).map(mapModuleRow) as Module[]
}

/**
 * Reconcile `catalogs.modules` after a module save.
 * Removes the module from every catalog except the target, and ensures
 * it's present in the target. Iterates all catalogs — small table, cheap.
 */
async function syncModuleCatalog(
  moduleId: string,
  targetCatalogId: string | null
): Promise<void> {
  const { data: catalogs, error } = await supabase
    .from("catalogs")
    .select("id, modules")

  if (error) throw error

  for (const catalog of catalogs ?? []) {
    const modules: string[] = catalog.modules ?? []
    const currentlyHas = modules.includes(moduleId)
    const shouldHave = catalog.id === targetCatalogId

    if (currentlyHas === shouldHave) continue

    const newModules = currentlyHas
      ? modules.filter((id) => id !== moduleId)
      : [...modules, moduleId]

    const { error: updateErr } = await supabase
      .from("catalogs")
      .update({ modules: newModules })
      .eq("id", catalog.id)

    if (updateErr) throw updateErr
  }
}

export async function saveModule(payload: {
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
  range_type?: string | null
  range_value?: string | null
  duration?: string | null
  element?: string | null
  timing?: string | null
  status?: "active" | "hidden"
  /** Target catalog (constellation), or null for none. Undefined = don't touch. */
  catalog_id?: string | null
}): Promise<void> {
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
    range_type: payload.range_type ?? null,
    range_value: payload.range_value ?? null,
    duration: payload.duration ?? null,
    element: payload.element ?? null,
    timing: payload.timing ?? null,
    status: payload.status ?? "active",
    updated_at: new Date().toISOString(),
  })
  if (error) throw error

  // Sync catalog membership — only when caller passed `catalog_id`.
  // `undefined` means "don't touch catalogs" (used by non-editor callers).
  if (payload.catalog_id !== undefined) {
    await syncModuleCatalog(payload.id, payload.catalog_id ?? null)
  }

  localStorage.removeItem(CACHE_KEY)
  localStorage.removeItem("astral_catalogs_last_fetch")
}

export async function deleteModule(id: string): Promise<void> {
  // Remove from any catalog still referencing this module.
  const { data: catalogs } = await supabase
    .from("catalogs")
    .select("id, modules")

  for (const catalog of catalogs ?? []) {
    const modules: string[] = catalog.modules ?? []
    if (!modules.includes(id)) continue
    await supabase
      .from("catalogs")
      .update({ modules: modules.filter((m) => m !== id) })
      .eq("id", catalog.id)
  }

  const { error } = await supabase.from("modules").delete().eq("id", id)
  if (error) throw error

  localStorage.removeItem(CACHE_KEY)
  localStorage.removeItem("astral_catalogs_last_fetch")
}