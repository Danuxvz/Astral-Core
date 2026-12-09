import { db } from "../db/Dexie"
import { supabase } from "../db/Supabase"
import type { Tag, WikiPage } from "../types/Types"

const TAGS_CACHE_KEY = "astral_tags_last_fetch"
const TAGS_TTL        = 60 * 60 * 1000  // 1 hour

/**
 * Fetch all tags.
 * Uses Dexie as a local cache; refetches from Supabase if the cache is stale
 * or if `force` is true. Always falls back to the cache if the network fails.
 */
export async function fetchTags(force = false): Promise<Tag[]> {
  const lastFetch = Number(localStorage.getItem(TAGS_CACHE_KEY) || 0)
  const now = Date.now()

  if (!force && now - lastFetch < TAGS_TTL) {
    const cached = await db.tag.toArray()
    if (cached.length > 0) return cached
  }

  const { data, error } = await supabase.from("tags").select("*")
  if (error) {
    console.error("Failed to fetch tags:", error)
    return await db.tag.toArray()
  }

  await db.tag.clear()
  if (data && data.length > 0) {
    await db.tag.bulkPut(data)
    localStorage.setItem(TAGS_CACHE_KEY, String(now))
  }
  return data ?? []
}

/** Fetch a single wiki page (cached, falls back to cache on error). */
export async function fetchWikiPage(slug: string): Promise<WikiPage | null> {
  const cached = await db.wiki_pages.get(slug)
  if (cached) return cached

  const { data, error } = await supabase
    .from("wiki_pages")
    .select("*")
    .eq("slug", slug)
    .single()

  if (error) {
    console.error(`Failed to fetch wiki page "${slug}":`, error)
    return null
  }
  if (data) await db.wiki_pages.put(data)
  return data
}