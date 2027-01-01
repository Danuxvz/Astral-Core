import { supabase } from "../db/Supabase"
import type { Session } from "@supabase/supabase-js"
import type { DraftContentType } from "../types/Types"

// Character skills are local drafts, not creator-owned catalog content.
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

/**
 * Resolve the public creator label from auth metadata.
 * Prefer a provider username over a person's display/full name; only use the
 * email as a last resort for providers that expose no username or name.
 */
export function getCreatorDisplayName(session: Session | null): string | null {
  if (!session?.user) return null

  const metadata = session.user.user_metadata ?? {}
  const identityMetadata = (session.user.identities ?? [])
    .map((identity) => identity.identity_data as Record<string, unknown> | null)
    .filter((identity): identity is Record<string, unknown> => Boolean(identity))
  const usernameFields = ["username", "user_name", "preferred_username", "global_name", "preferredUsername"]
  const candidates = [
    ...usernameFields.map((field) => metadata[field]),
    ...identityMetadata.flatMap((identity) => usernameFields.map((field) => identity[field])),
    metadata.full_name,
    metadata.name,
  ]

  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim()
  }

  const email = session.user.email
  return typeof email === "string" && email.trim() ? email.trim() : null
}

export function getCreatorIdentity(
  session: Session | null,
  adminMode: boolean = false
): { created_by: string; creator_tag: string | null } {
  if (!session) {
    return {
      created_by: "anonymous",
      creator_tag: null,
    }
  }

  const creatorTag = getCreatorDisplayName(session)

  // Admin Mode publishes content under the system identity,
  // while retaining the administrator's display name as attribution.
  if (isAdminSession(session) && adminMode) {
    return {
      created_by: "system",
      creator_tag: creatorTag,
    }
  }

  return {
    created_by: session.user.id,
    creator_tag: creatorTag,
  }
}

export async function fetchContentCounts(
  identity: string
): Promise<Record<DraftContentType, number>> {
  const entries = await Promise.all(
    (Object.entries(TABLES) as [DraftContentType, string | null][]).map(
      async ([type, table]) => {
        if (!table) return [type, 0] as const

        let query = supabase
          .from(table)
          .select("*", { count: "exact", head: true })
          .eq("created_by", identity)

        if (type === "character") {
          query = query.eq("character_kind", "character") as typeof query
        }

        if (type === "npc") {
          query = query.eq("character_kind", "npc") as typeof query
        }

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
