import { supabase } from "../db/Supabase"
import type { Session } from "@supabase/supabase-js"
import type { DraftContentType } from "../types/Types"

// character_skill is a local draft category, not creator-owned catalog content.
// Keeping it as null lets the counts shape remain exhaustive without querying a
// remote table that does not have a created_by column.
const TABLES: Record<DraftContentType, string | null> = {
  module: "modules",
  skill: "skills",
  perk: "perks",
  catalog: "catalogs",
  item: "items",
  job: "jobs",
  tag: "tags",
  astral_core: "astral_cores",
  character_skill: null,
  character: "characters",
  npc: "characters",
}

export function isAdminSession(session: Session | null): boolean {
  return session?.user?.app_metadata?.role === "admin"
}

export function getCreatorIdentity(
  session: Session | null,
  adminMode: boolean = false
): { created_by: string; creator_tag: string | null } {
  if (!session) {
    return { created_by: "anonymous", creator_tag: null }
  }
  // `adminMode` only fires for admin sessions. Non-admins still attribute
  // content to their own user id even if the persisted flag is stale.
  if (isAdminSession(session) && adminMode) {
    return {
      created_by: "system",
      creator_tag: session.user.email ?? null,
    }
  }
  return {
    created_by: session.user.id,
    creator_tag: session.user.email ?? null,
  }
}

export async function fetchContentCounts(
  identity: string
): Promise<Record<DraftContentType, number>> {
  const entries = await Promise.all(
    (Object.entries(TABLES) as [DraftContentType, string | null][]).map(
      async ([type, table]) => {
        if (!table) return [type, 0] as const

        let query = supabase.from(table).select("*", { count: "exact", head: true }).eq("created_by", identity)
        if (type === "character") query = query.eq("character_kind", "character") as typeof query
        if (type === "npc") query = query.eq("character_kind", "npc") as typeof query
        const { count, error } = await query

        if (error) {
          console.warn(`Failed to count ${table}:`, error)
          return [type, 0] as const
        }
        return [type, count ?? 0] as const
      }
    )
  )
  return Object.fromEntries(entries) as Record<DraftContentType, number>
}
