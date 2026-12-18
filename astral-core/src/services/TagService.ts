import { db } from "../db/Dexie"
import { supabase } from "../db/Supabase"
import type { Tag, WikiPage } from "../types/Types"

const TAGS_CACHE_KEY = "astral_tags_last_fetch"
const TAGS_TTL = 60 * 60 * 1000  // 1 hour

/**
 * Fetch all **active** tags (public catalog).
 * Uses Dexie as a local cache; refetches from Supabase if the cache is
 * stale or if `force` is true. Always falls back to the cache on error.
 */
export async function fetchTags(force = false): Promise<Tag[]> {
  const lastFetch = Number(localStorage.getItem(TAGS_CACHE_KEY) || 0)
  const now = Date.now()

  if (!force && now - lastFetch < TAGS_TTL) {
    const cached = await db.tag.toArray()
    if (cached.length > 0) return cached
  }

  const { data, error } = await supabase
    .from("tags")
    .select("*")
    .eq("status", "active")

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

/** All tags owned by `userId` — includes hidden. Used by the studio. */
export async function fetchUserTags(userId: string): Promise<Tag[]> {
  const { data, error } = await supabase
    .from("tags")
    .select("*")
    .eq("created_by", userId)
    .order("name", { ascending: true })

  if (error) {
    console.error("Failed to fetch user tags:", error)
    return []
  }
  return (data ?? []) as Tag[]
}

export async function saveTag(payload: {
  id: string
  created_by: string
  creator_tag?: string | null
  name: string
  description: string
  slug: string
  category?: string | null
  bg_color?: string | null
  text_color?: string | null
  border_color?: string | null
  wiki_slug?: string | null
  sort_order?: number | null
  status?: "active" | "hidden"
}): Promise<void> {
  const { error } = await supabase.from("tags").upsert({
    id: payload.id,
    created_by: payload.created_by,
    creator_tag: payload.creator_tag ?? null,
    name: payload.name,
    description: payload.description,
    slug: payload.slug,
    category: payload.category ?? null,
    bg_color: payload.bg_color ?? null,
    text_color: payload.text_color ?? null,
    border_color: payload.border_color ?? null,
    wiki_slug: payload.wiki_slug ?? null,
    sort_order: payload.sort_order ?? null,
    status: payload.status ?? "active",
    updated_at: new Date().toISOString(),
  })
  if (error) throw error
  localStorage.removeItem(TAGS_CACHE_KEY)
}

export async function deleteTag(id: string): Promise<void> {
  const { error } = await supabase.from("tags").delete().eq("id", id)
  if (error) throw error
  localStorage.removeItem(TAGS_CACHE_KEY)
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