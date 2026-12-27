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
  ids?: string[],
): Promise<SkillWithModules[]> {
  const uniqueIds = ids ? [...new Set(ids.filter(Boolean))] : null
  if (uniqueIds && uniqueIds.length === 0) return []

  let q = supabase.from("skills").select("*").order("name", { ascending: true })
  if (userId) q = q.eq("created_by", userId)
  if (status) q = q.eq("status", status)
  if (uniqueIds) q = q.in("id", uniqueIds)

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
  const moduleDataRes = moduleIds.length > 0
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

  const modulesBySkill: Record<string, (SkillModule & { module: Module })[]> = {}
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
  for (const restriction of skillRestrictions) {
    if (!restrictionIdsBySkill[restriction.skill_id]) restrictionIdsBySkill[restriction.skill_id] = []
    restrictionIdsBySkill[restriction.skill_id].push(restriction.restriction_id)
  }

  return skills.map((skill) => {
    const raw = modulesBySkill[skill.id] ?? []
    const slotMap: (SkillModule & { module: Module })[] = []
    for (const module of raw) slotMap[module.position] = module
    for (let i = 0; i < skill.slots; i++) {
      if (!slotMap[i]) slotMap[i] = null as any
    }
    return {
      ...skill,
      modules: slotMap,
      restriction_ids: restrictionIdsBySkill[skill.id] ?? [],
    }
  })
}

export function fetchUserSkillsFull(userId: string): Promise<SkillWithModules[]> {
  return fetchSkillsFull(userId)
}

export function fetchAllSkillsFull(): Promise<SkillWithModules[]> {
  return fetchSkillsFull(undefined, "active")
}

/** Fetch only the skill definitions referenced by one character. */
export function fetchSkillsByIdsFull(ids: string[]): Promise<SkillWithModules[]> {
  return fetchSkillsFull(undefined, undefined, ids)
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

  await supabase.from("skill_modules").delete().eq("skill_id", payload.id)
  if (payload.modules.length > 0) {
    const { error } = await supabase.from("skill_modules").insert(
      payload.modules.map((module) => ({
        id: module.id,
        skill_id: payload.id,
        module_id: module.module_id,
        position: module.position,
        sp_cost: module.sp_cost,
        module_restriction_id: module.module_restriction_id ?? null,
      }))
    )
    if (error) throw error
  }

  await supabase.from("skill_restrictions").delete().eq("skill_id", payload.id)
  if (payload.restrictions.length > 0) {
    const { error } = await supabase.from("skill_restrictions").insert(
      payload.restrictions.map((restrictionId) => ({
        skill_id: payload.id,
        restriction_id: restrictionId,
      }))
    )
    if (error) throw error
  }

  localStorage.removeItem(CACHE_KEY)
}

export async function deleteSkill(id: string): Promise<void> {
  await supabase.from("skill_modules").delete().eq("skill_id", id)
  await supabase.from("skill_restrictions").delete().eq("skill_id", id)
  await supabase.from("skills").delete().eq("id", id)
  localStorage.removeItem(CACHE_KEY)
}
