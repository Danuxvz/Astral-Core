import { supabase } from "../db/Supabase"
import { fetchPerksByIds } from "./PerkService"
import type { Perk } from "../types/Types"

/** Load the full perk definitions referenced by a published character/NPC. */
export async function fetchPublishedCharacterPerks(characterId: string): Promise<Perk[]> {
  const { data, error } = await (supabase.from("character_perks") as any)
    .select("perk_id")
    .eq("character_id", characterId)

  if (error) throw error

  const rows = (data ?? []) as Array<{ perk_id?: string | null }>
  const perkIds: string[] = [...new Set<string>(rows
    .map((row) => String(row.perk_id ?? "").trim())
    .filter((id): id is string => id.length > 0))]
  return perkIds.length ? fetchPerksByIds(perkIds) : []
}
