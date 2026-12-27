import { supabase } from "../db/Supabase"
import { db } from "../db/Dexie"
import type { Perk } from "../types/Types"

const CACHE_KEY = "astral_perks_last_fetch"
const CACHE_TTL = import.meta.env.DEV ? 5_000 : 10 * 60 * 1000
const RESTRICTION_CACHE_KEY = "astral_skill_restriction_defs_last_fetch"
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Synthetic legacy perk keys must not be sent to UUID-backed Supabase columns. */
export function isUuid(value: string): boolean {
  return UUID_REGEX.test(value)
}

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

/** Resolves owned perk definitions, including entries not present in the active list. */
export async function fetchPerksByIds(ids: string[]): Promise<Perk[]> {
  const uniqueIds = [...new Set(ids.filter(Boolean))]
  if (uniqueIds.length === 0) return []

  const cached = await db.perks.where("id").anyOf(uniqueIds).toArray()
  const cachedIds = new Set(cached.map((perk) => perk.id))
  const missingIds = uniqueIds.filter((id) => !cachedIds.has(id) && isUuid(id))
  if (missingIds.length === 0) return cached as unknown as Perk[]

  const { data, error } = await supabase.from("perks").select("*").in("id", missingIds)
  if (error) {
    console.error("Failed to resolve owned perk definitions", error)
    return cached as unknown as Perk[]
  }

  const fetched = (data ?? []).map(mapPerkRow)
  if (fetched.length) await db.perks.bulkPut(fetched)
  return [...(cached as unknown as Perk[]), ...fetched]
}

export async function fetchUserPerks(userId: string): Promise<Perk[]> {
  const { data, error } = await supabase
    .from("perks")
    .select("*")
    .eq("created_by", userId)
    .order("name", { ascending: true })

  if (error) {
    console.error("Failed to fetch user perks", error)
    return []
  }

  return (data ?? []).map(mapPerkRow) as Perk[]
}

export async function fetchRestrictionPerks(): Promise<Perk[]> {
  const { data, error } = await supabase
    .from("perks")
    .select("*")
    .eq("perk_type", "Restricción")
    .eq("status", "active")
    .order("name", { ascending: true })

  if (error) {
    console.error("Failed to fetch restriction perks", error)
    return []
  }

  return (data ?? []).map(mapPerkRow) as Perk[]
}

export async function savePerk(payload: {
  id: string
  created_by: string
  creator_tag?: string | null
  name: string
  description: string
  tier: number
  perk_type: "Perk" | "Restricción"
  icon: string
  tags: string[]
  astral_core_id?: string | null
  slots_bonus?: number | null
  granted_job_id?: string | null
  module_slots_target?: string | null
  module_slots_bonus?: number | null
  status?: "active" | "hidden"
}): Promise<void> {
  const { error } = await supabase.from("perks").upsert({
    id: payload.id,
    created_by: payload.created_by,
    creator_tag: payload.creator_tag ?? null,
    name: payload.name,
    description: payload.description,
    content_type: "perk",
    tier: payload.tier,
    perk_type: payload.perk_type,
    icon: payload.icon,
    tags: payload.tags,
    astral_core_id: payload.astral_core_id ?? null,
    slots_bonus: payload.slots_bonus ?? null,
    granted_job_id: payload.granted_job_id ?? null,
    module_slots_target: payload.module_slots_target ?? null,
    module_slots_bonus: payload.module_slots_bonus ?? null,
    status: payload.status ?? "active",
    updated_at: new Date().toISOString(),
  })
  if (error) throw error

  localStorage.removeItem(CACHE_KEY)
  if (payload.perk_type === "Restricción") {
    localStorage.removeItem(RESTRICTION_CACHE_KEY)
  }
}

export async function deletePerk(id: string): Promise<void> {
  const { error } = await supabase.from("perks").delete().eq("id", id)
  if (error) throw error
  localStorage.removeItem(CACHE_KEY)
  localStorage.removeItem(RESTRICTION_CACHE_KEY)
}
