import { supabase } from "../db/Supabase"
import type {
  Skill,
  SkillModule,
  SkillWithModules,
  Module,
} from "../types/Types"

const CACHE_KEY = "astral_skills_last_fetch"

function mapSkillRow(row: any): Skill {
  const { content_type, sp_cost, ep_cost, ...rest } = row
  return {
    ...rest,
    contentType: content_type ?? "skill",
    spCost: sp_cost ?? 0,
    epCost: ep_cost ?? 0,
  } as Skill
}

async function fetchSkillsFull(
  userId?: string,
  status?: string,
  requestedIds?: string[]
): Promise<SkillWithModules[]> {
  const uniqueRequestedIds = requestedIds
    ? [...new Set(requestedIds.filter((id) => typeof id === "string" && id.length > 0))]
    : null
  if (uniqueRequestedIds && uniqueRequestedIds.length === 0) return []

  let q = supabase.from("skills").select("*").order("name", { ascending: true })
  if (userId) q = q.eq("created_by", userId)
  if (status) q = q.eq("status", status)
  if (uniqueRequestedIds) q = q.in("id", uniqueRequestedIds)

  const skillsRes = await q
  if (skillsRes.error) {
    console.error("Failed to fetch skills", skillsRes.error)
    return []
  }

  const skills = (skillsRes.data ?? []).map(mapSkillRow)
  if (skills.length === 0) return []

  const skillIds = skills.map((s) => s.id)

  const [modulesRes, restrictionsRes] = await Promise.all([
    supabase
      .from("skill_modules")
      .select("*")
      .in("skill_id", skillIds)
      .order("position", { ascending: true }),
    supabase
      .from("skill_restrictions")
      .select("*")
      .in("skill_id", skillIds),
  ])

  const skillModules = modulesRes.data ?? []
  const skillRestrictions = restrictionsRes.data ?? []

  const moduleIds = [...new Set(skillModules.map((m: any) => m.module_id))]

  const moduleDataRes =
    moduleIds.length > 0
      ? await supabase.from("modules").select("*").in("id", moduleIds)
      : { data: [] as any[] }

  const moduleData: Record<string, Module> = {}
  for (const row of moduleDataRes.data ?? []) {
    moduleData[row.id] = {
      ...row,
      contentType: "module" as const,
      sync_status: "synced",
      updated_at: row.updated_at ?? new Date().toISOString(),
    } as Module & { sync_status: string; updated_at: string }
  }

  const modulesBySkill: Record<
    string,
    (SkillModule & { module: Module })[]
  > = {}
  for (const sm of skillModules) {
    const mod = moduleData[sm.module_id]
    if (!mod) continue
    const entry: SkillModule & { module: Module } = {
      id: sm.id,
      skill_id: sm.skill_id,
      module_id: sm.module_id,
      position: sm.position,
      sp_cost: sm.sp_cost,
      module_restriction_id: sm.module_restriction_id,
      module: mod,
    }
    if (!modulesBySkill[sm.skill_id]) modulesBySkill[sm.skill_id] = []
    modulesBySkill[sm.skill_id].push(entry)
  }

  const restrictionIdsBySkill: Record<string, string[]> = {}
  for (const r of skillRestrictions) {
    if (!restrictionIdsBySkill[r.skill_id]) {
      restrictionIdsBySkill[r.skill_id] = []
    }
    restrictionIdsBySkill[r.skill_id].push(r.restriction_id)
  }

  return skills.map((s) => {
    const raw = modulesBySkill[s.id] ?? []
    const slotMap: (SkillModule & { module: Module })[] = []
    for (const m of raw) slotMap[m.position] = m
    for (let i = 0; i < s.slots; i++) {
      if (!slotMap[i]) slotMap[i] = null as any
    }
    return {
      ...s,
      modules: slotMap,
      restriction_ids: restrictionIdsBySkill[s.id] ?? [],
    }
  })
}

export function fetchUserSkillsFull(
  userId: string
): Promise<SkillWithModules[]> {
  return fetchSkillsFull(userId)
}

export function fetchAllSkillsFull(): Promise<SkillWithModules[]> {
  return fetchSkillsFull(undefined, "active")
}

/** Fetches full skill definitions by ID, including module and restriction rows.
 * This deliberately does not filter by status: a character may still own a
 * skill whose catalogue definition is hidden or no longer published.
 */
export function fetchSkillsByIdsFull(ids: string[]): Promise<SkillWithModules[]> {
  const uniqueIds = [...new Set(ids.filter((id) => typeof id === "string" && id.length > 0))]
  if (uniqueIds.length === 0) return Promise.resolve([])
  return fetchSkillsFull(undefined, undefined, uniqueIds)
}

export async function saveSkill(payload: {
  id: string
  created_by: string
  creator_tag?: string | null
  name: string
  description: string
  source: "core" | "item"
  stat_a: string
  stat_b: string
  slots: number
  sp_cost: number
  ep_cost: number
  modules: {
    id: string
    module_id: string
    position: number
    sp_cost: number
    module_restriction_id?: string | null
  }[]
  restrictions: string[]
  status?: "active" | "hidden" | "flagged" | "removed"
}): Promise<void> {
  const { error: skillErr } = await supabase.from("skills").upsert({
    id: payload.id,
    created_by: payload.created_by,
    creator_tag: payload.creator_tag ?? null,
    name: payload.name,
    description: payload.description,
    content_type: "skill",
    source: payload.source,
    stat_a: payload.stat_a,
    stat_b: payload.stat_b,
    slots: payload.slots,
    sp_cost: payload.sp_cost,
    ep_cost: payload.ep_cost,
    status: payload.status ?? "active",
  })
  if (skillErr) throw skillErr

  const { error: deleteModulesError } = await supabase
    .from("skill_modules")
    .delete()
    .eq("skill_id", payload.id)
  if (deleteModulesError) throw deleteModulesError

  if (payload.modules.length > 0) {
    const { error } = await supabase.from("skill_modules").insert(
      payload.modules.map((m) => ({
        id: m.id,
        skill_id: payload.id,
        module_id: m.module_id,
        position: m.position,
        sp_cost: m.sp_cost,
        module_restriction_id: m.module_restriction_id ?? null,
      }))
    )
    if (error) throw error
  }

  const { error: deleteRestrictionsError } = await supabase
    .from("skill_restrictions")
    .delete()
    .eq("skill_id", payload.id)
  if (deleteRestrictionsError) throw deleteRestrictionsError

  if (payload.restrictions.length > 0) {
    const restrictionIds = [...new Set(payload.restrictions)]
    const { error } = await supabase.from("skill_restrictions").insert(
      restrictionIds.map((rid) => ({
        skill_id: payload.id,
        restriction_id: rid,
      }))
    )
    if (error) throw error
  }

  localStorage.removeItem(CACHE_KEY)
}

export async function deleteSkill(id: string): Promise<void> {
  const { error: modulesError } = await supabase.from("skill_modules").delete().eq("skill_id", id)
  if (modulesError) throw modulesError
  const { error: restrictionsError } = await supabase.from("skill_restrictions").delete().eq("skill_id", id)
  if (restrictionsError) throw restrictionsError
  const { error: skillError } = await supabase.from("skills").delete().eq("id", id)
  if (skillError) throw skillError
  localStorage.removeItem(CACHE_KEY)
}
