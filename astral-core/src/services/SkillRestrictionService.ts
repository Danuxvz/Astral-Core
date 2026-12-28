import { supabase } from "../db/Supabase"
import { db } from "../db/Dexie"
import type { Perk, SkillRestrictionDef } from "../types/Types"
import { fetchRestrictionPerks } from "./PerkService"

const CACHE_KEY = "astral_skill_restriction_defs_last_fetch"
const CACHE_TTL = import.meta.env.DEV ? 5_000 : 30 * 60 * 1000

/**
 * Convert a restriction-type Perk into the SkillRestrictionDef shape
 * the skill editor consumes.
 *
 * Note: `ep_cost` and `no_passive` are hardcoded defaults here. The
 * base rules table (`skill_restriction_defs`) still authors those
 * fields for things like Acción Doble (no_passive = true) — but
 * restriction *perks* convey their EP/passive information through the
 * description text, not structured fields.
 */
function perkToRestrictionDef(perk: Perk): SkillRestrictionDef {
  return {
    id: perk.id,
    created_by: perk.created_by,
    creator_tag: perk.creator_tag,
    name: perk.name,
    description: perk.description,
    slots_bonus: perk.slots_bonus ?? 0,
    ep_cost: 0,
    no_passive: false,
  }
}

async function fetchBaseRestrictions(): Promise<SkillRestrictionDef[]> {
  const last = Number(localStorage.getItem(CACHE_KEY) || 0)
  const now = Date.now()

  if (now - last < CACHE_TTL) {
    const cached = await db.skill_restriction_defs.toArray()
    if (cached.length > 0) {
      return cached as unknown as SkillRestrictionDef[]
    }
  }

  const { data, error } = await supabase
    .from("skill_restriction_defs")
    .select("*")
    .order("sort_order", { ascending: true })

  if (error) {
    console.error("Failed to fetch base skill restriction defs", error)
    const cached = await db.skill_restriction_defs.toArray()
    return cached as unknown as SkillRestrictionDef[]
  }

  if (data) {
    await db.skill_restriction_defs.clear()
    await db.skill_restriction_defs.bulkPut(data)
    localStorage.setItem(CACHE_KEY, String(now))
  }

  return (data ?? []) as SkillRestrictionDef[]
}

export interface SkillRestrictionDefinitions {
  /** Built-in defaults from skill_restriction_defs. */
  baseDefs: SkillRestrictionDef[]
  /** Defaults plus restriction-type perks available in the catalog. */
  defs: SkillRestrictionDef[]
}

export async function fetchSkillRestrictionDefinitions(): Promise<SkillRestrictionDefinitions> {
  const [baseDefs, restrictionPerks] = await Promise.all([
    fetchBaseRestrictions(),
    fetchRestrictionPerks(),
  ])

  return {
    baseDefs,
    defs: [...baseDefs, ...restrictionPerks.map(perkToRestrictionDef)],
  }
}

export async function fetchSkillRestrictionDefs(): Promise<SkillRestrictionDef[]> {
  return (await fetchSkillRestrictionDefinitions()).defs
}