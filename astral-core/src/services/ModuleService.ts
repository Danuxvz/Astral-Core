import { supabase } from "../db/Supabase"
import { db } from "../db/Dexie"
import type { Module } from "../types/Types"

const CACHE_KEY = "astral_modules_last_fetch"
const CACHE_TTL = 10 * 60 * 1000

/**
 * Map a raw Supabase row to our `Module` type.
 * - `content_type` → `contentType`
 * - Drops the legacy `range_tag` / `effect_tag` / `effect_value` columns
 *   if they're still present in the DB (safe pre-migration).
 */
function mapModuleRow(row: any): Module & { sync_status: "synced"; updated_at: string } {
  const {
    content_type,
    range_tag: _rt,
    effect_tag: _et,
    effect_value: _ev,
    ...rest
  } = row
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