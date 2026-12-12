import { supabase } from "../db/Supabase"
import { db } from "../db/Dexie"
import type { Catalog } from "../types/Types"

const CACHE_KEY = "astral_catalogs_last_fetch"
const CACHE_TTL = 60 * 1000


export async function fetchCatalogs(): Promise<Catalog[]> {
  const last = Number(localStorage.getItem(CACHE_KEY) || 0)
  const now = Date.now()

  if (now - last < CACHE_TTL) {
    const cached = await db.catalogs.toArray()
    if (cached.length > 0) return cached as unknown as Catalog[]
  }

  const { data, error } = await supabase
    .from("catalogs")
    .select("*")
    .order("name", { ascending: true })

  if (error) {
    console.error("Failed to fetch catalogs", error)
    const cached = await db.catalogs.toArray()
    return cached as unknown as Catalog[]
  }

  if (data) {
    const rows = data.map((row: any) => {
      const { content_type, ...rest } = row
      return {
        ...rest,
        contentType: content_type ?? "catalog",
        modules: row.modules ?? [],
        perks: row.perks ?? [],
        alignments: row.alignments ?? [],
      }
    })
    await db.catalogs.clear()
    await db.catalogs.bulkPut(rows)
    localStorage.setItem(CACHE_KEY, String(now))
    return rows
  }

  return []
}