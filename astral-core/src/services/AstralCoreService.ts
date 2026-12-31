import { supabase } from "../db/Supabase"
import { db } from "../db/Dexie"
import type { AstralCore, StatUpgrade } from "../types/Types"

const CACHE_KEY = "astral_astral_cores_last_fetch"
const CACHE_TTL = import.meta.env.DEV ? 5_000 : 30 * 60 * 1000

/**
 * Coerce the raw JSONB `stat_upgrades` column into a well-typed record.
 * Keys are tier numbers-as-strings; values are arrays of validated
 * { stat, value } pairs. Malformed entries are dropped.
 */
function normalizeStatUpgrades(raw: unknown): Record<string, StatUpgrade[]> {
  if (!raw || typeof raw !== "object") return {}
  const out: Record<string, StatUpgrade[]> = {}
  for (const [key, list] of Object.entries(raw as Record<string, unknown>)) {
    if (!Array.isArray(list)) continue
    const valid = list.filter((item: any) => {
      if (!item || typeof item !== "object") return false
      if (typeof item.stat !== "string" || typeof item.value !== "number") return false
      return true
    }) as StatUpgrade[]
    if (valid.length > 0) out[key] = valid
  }
  return out
}

function mapAstralCoreRow(row: any): AstralCore & { sync_status: "synced"; updated_at: string } {
  const { content_type, stat_upgrades, ...rest } = row
  return {
    ...rest,
    contentType: content_type ?? "astral_core",
    stat_upgrades: normalizeStatUpgrades(stat_upgrades),
    sync_status: "synced",
    updated_at: row.updated_at ?? new Date().toISOString(),
  }
}

export async function fetchAstralCores(force = false): Promise<AstralCore[]> {
  const last = Number(localStorage.getItem(CACHE_KEY) || 0)
  const now = Date.now()
  if (!force && now - last < CACHE_TTL) {
    const cached = await db.astral_cores.toArray()
    if (cached.length > 0) return cached as unknown as AstralCore[]
  }

  const { data, error } = await supabase.from("astral_cores").select("*").order("name", { ascending: true })
  if (error) {
    console.error("Failed to fetch astral cores", error)
    const cached = await db.astral_cores.toArray()
    return cached as unknown as AstralCore[]
  }

  if (data) {
    const rows = data.map(mapAstralCoreRow)
    await db.astral_cores.clear()
    await db.astral_cores.bulkPut(rows)
    localStorage.setItem(CACHE_KEY, String(now))
  }
  return (data ?? []).map(mapAstralCoreRow) as AstralCore[]
}

/** Resolve only the Astral Core records referenced by the character's perks. */
export async function fetchAstralCoresByIds(ids: string[]): Promise<AstralCore[]> {
  const uniqueIds = [...new Set(ids.filter(Boolean))]
  if (uniqueIds.length === 0) return []

  const cached = await db.astral_cores.where("id").anyOf(uniqueIds).toArray()
  const cachedIds = new Set(cached.map((core) => core.id))
  const missingIds = uniqueIds.filter((id) => !cachedIds.has(id))
  if (missingIds.length === 0) return cached as unknown as AstralCore[]

  const { data, error } = await supabase.from("astral_cores").select("*").in("id", missingIds)
  if (error) {
    console.error("Failed to resolve referenced Astral Cores", error)
    return cached as unknown as AstralCore[]
  }

  const resolved = (data ?? []).map(mapAstralCoreRow)
  if (resolved.length > 0) await db.astral_cores.bulkPut(resolved)
  return [...cached as unknown as AstralCore[], ...resolved]
}
