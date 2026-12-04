import { db } from "../Dexie"
import { supabase } from "../Supabase"

const CACHE_TTL = 24 * 60 * 60 * 1000  // 24 hours

/**
 * Fetch a collection (modules, skills, perks, items, jobs) with optional search.
 * Uses Dexie as a local cache; refetches from Supabase if cache is stale.
 */
export async function fetchCollection(
  collection: "modules" | "skills" | "perks" | "items" | "jobs",
  search?: string,
  limit = 50
) {
  const table = (db as any)[collection]
  const now = Date.now()

  // Build cache search key (simple heuristic)
  const cacheKey = `${collection}_${search || "all"}_${limit}`

  // Try to get from cache (not stale)
  const cached = await table.where("id").startsWith(cacheKey).toArray()
  if (cached.length && (cached[0]._cacheTime || 0) > now - CACHE_TTL) {
    return cached
  }

  // Fetch from Supabase
  let query = supabase.from(collection).select("*").limit(limit)
  if (search) {
    query = query.ilike("name", `%${search}%`)
  }

  const { data, error } = await query
  if (error) {
    console.error(`Fetch ${collection} error:`, error)
    return []
  }

  if (data) {
    // Store in cache with timestamp and a special key prefix for searching
    const cacheItems = data.map(item => ({
      ...item,
      id: `${cacheKey}_${item.id}`,   // prefix to group same searches
      _cacheTime: now,
      sync_status: "synced"
    }))
    await table.bulkPut(cacheItems)
  }

  return data || []
}

/**
 * Fetch a single item by ID, checking local cache first.
 */
export async function fetchSingle(
  collection: "modules" | "skills" | "perks" | "items" | "jobs",
  id: string
) {
  // First try local DB (both direct ID and any cached prefixed version)
  const local = await (db as any)[collection].get(id)
  if (local && local.sync_status === "synced") return local

  // Try searching in cache (if id was stored with prefix)
  const allCached = await (db as any)[collection].toArray()
  const foundCached = allCached.find((item: any) => item.id.endsWith(`_${id}`))
  if (foundCached && foundCached.sync_status === "synced") return foundCached

  // Fetch from server
  const { data, error } = await supabase
    .from(collection)
    .select("*")
    .eq("id", id)
    .single()

  if (error) {
    console.error(`Fetch single ${collection} error:`, error)
    return null
  }

  // Store in local DB with original id
  await (db as any)[collection].put({ ...data, sync_status: "synced" })
  return data
}