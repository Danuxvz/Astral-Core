import { supabase } from "../db/Supabase"
import { db } from "../db/Dexie"
import type { Perk } from "../types/Types"

const CACHE_KEY = "astral_perks_last_fetch"
const CACHE_TTL = 10 * 60 * 1000

function mapPerkRow(
  row: any
): Perk & { sync_status: "synced"; updated_at: string } {
  const { content_type, ...rest } = row
  return {
    ...rest,
    contentType: content_type ?? "perk",
    sync_status: "synced",
    updated_at: row.updated_at ?? new Date().toISOString(),
  }
}

export async function fetchPerks(): Promise<Perk[]> {
  const last = Number(localStorage.getItem(CACHE_KEY) || 0)
  const now = Date.now()

  if (now - last < CACHE_TTL) {
    const cached = await db.perks.toArray()
    if (cached.length > 0) return cached as unknown as Perk[]
  }

  const { data, error } = await supabase
    .from("perks")
    .select("*")
    .eq("status", "active")
    .order("name", { ascending: true })

  if (error) {
    console.error("Failed to fetch perks", error)
    const cached = await db.perks.toArray()
    return cached as unknown as Perk[]
  }

  if (data) {
    const rows = data.map(mapPerkRow)
    await db.perks.clear()
    await db.perks.bulkPut(rows)
    localStorage.setItem(CACHE_KEY, String(now))
  }

  return (data ?? []).map(mapPerkRow) as Perk[]
}