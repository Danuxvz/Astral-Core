import { supabase } from "../db/Supabase"
import { db } from "../db/Dexie"
import type { SkillRestrictionDef } from "../types/Types"

const CACHE_KEY = "astral_skill_restriction_defs_last_fetch"
const CACHE_TTL = import.meta.env.DEV ? 5_000 : 30 * 60 * 1000

export async function fetchSkillRestrictionDefs(): Promise<
  SkillRestrictionDef[]
> {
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
    console.error("Failed to fetch skill restriction defs", error)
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