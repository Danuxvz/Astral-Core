import { supabase } from "../db/Supabase"
import { db } from "../db/Dexie"
import type { AstralCore } from "../types/Types"

const CACHE_KEY = "astral_astral_cores_last_fetch"
const CACHE_TTL = import.meta.env.DEV ? 5_000 : 30 * 60 * 1000

function mapAstralCoreRow(
  row: any
): AstralCore & { sync_status: "synced"; updated_at: string } {
  const { content_type, ...rest } = row
  return {
    ...rest,
    contentType: content_type ?? "astral_core",
    sync_status: "synced",
    updated_at: row.updated_at ?? new Date().toISOString(),
  }
}

export async function fetchAstralCores(): Promise<AstralCore[]> {
  const last = Number(localStorage.getItem(CACHE_KEY) || 0)
  const now = Date.now()

  if (now - last < CACHE_TTL) {
    const cached = await db.astral_cores.toArray()
    if (cached.length > 0) return cached as unknown as AstralCore[]
  }

  const { data, error } = await supabase
    .from("astral_cores")
    .select("*")
    .order("name", { ascending: true })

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