import { supabase } from "../db/Supabase"
import type { Skill, SkillModule, SkillWithModules, Module } from "../types/Types"
import { fetchModulesByIds } from "./ModuleService"
import { resolveModuleVariant } from "./moduleVariants"

const CACHE_KEY = "astral_skills_last_fetch"
function mapSkillRow(row: any): Skill {
  const { content_type, sp_cost, ep_cost, ...rest } = row
  return { ...rest, contentType: content_type ?? "skill", spCost: sp_cost ?? 0, epCost: ep_cost ?? 0 } as Skill
}

async function fetchSkillsFull(userId?: string, status?: string, requestedIds?: string[]): Promise<SkillWithModules[]> {
  const requested = requestedIds ? [...new Set(requestedIds.filter((id) => typeof id === "string" && id.length > 0))] : null
  if (requested && !requested.length) return []
  let query = supabase.from("skills").select("*").order("name", { ascending: true })
  if (userId) query = query.eq("created_by", userId)
  if (status) query = query.eq("status", status)
  if (requested) query = query.in("id", requested)
  const skillsRes = await query
  if (skillsRes.error) { console.error("Failed to fetch skills", skillsRes.error); return [] }
  const skills = (skillsRes.data ?? []).map(mapSkillRow)
  if (!skills.length) return []
  const skillIds = skills.map((skill) => skill.id)
  const [modulesRes, restrictionsRes] = await Promise.all([
    supabase.from("skill_modules").select("*").in("skill_id", skillIds).order("position", { ascending: true }),
    supabase.from("skill_restrictions").select("*").in("skill_id", skillIds),
  ])
  if (modulesRes.error) throw modulesRes.error
  if (restrictionsRes.error) throw restrictionsRes.error
  const relations = modulesRes.data ?? []
  const moduleIds = [...new Set(relations.map((entry: any) => entry.module_id))]
  const resolved = moduleIds.length ? await fetchModulesByIds(moduleIds) : []
  const baseById: Record<string, Module> = {}
  for (const module of resolved) baseById[module.id] = module
  const modulesBySkill: Record<string, (SkillModule & { module: Module })[]> = {}
  for (const relation of relations as any[]) {
    const base = baseById[relation.module_id]
    if (!base) continue
    const catalogId = relation.catalog_id ?? null
    const module = resolveModuleVariant(base, catalogId)
    const entry: SkillModule & { module: Module } = {
      id: relation.id, skill_id: relation.skill_id, module_id: relation.module_id,
      position: relation.position, sp_cost: relation.sp_cost,
      module_restriction_id: relation.module_restriction_id,
      catalog_id: catalogId, module,
    }
    ;(modulesBySkill[relation.skill_id] ??= []).push(entry)
  }
  const restrictionsBySkill: Record<string, string[]> = {}
  for (const relation of restrictionsRes.data ?? []) (restrictionsBySkill[relation.skill_id] ??= []).push(relation.restriction_id)
  return skills.map((skill) => {
    const slots: (SkillModule & { module: Module })[] = []
    for (const relation of modulesBySkill[skill.id] ?? []) slots[relation.position] = relation
    for (let i=0; i<skill.slots; i++) if (!slots[i]) slots[i] = null as any
    return { ...skill, modules: slots, restriction_ids: restrictionsBySkill[skill.id] ?? [] }
  })
}
export function fetchUserSkillsFull(userId: string): Promise<SkillWithModules[]> { return fetchSkillsFull(userId) }
export function fetchAllSkillsFull(): Promise<SkillWithModules[]> { return fetchSkillsFull(undefined, "active") }
const skillsByIdsInFlight = new Map<string, Promise<SkillWithModules[]>>()

export function fetchSkillsByIdsFull(ids: string[]): Promise<SkillWithModules[]> {
  const unique = [...new Set(ids.filter((id) => typeof id === "string" && id.length > 0))].sort()
  if (!unique.length) return Promise.resolve([])
  const cacheKey = unique.join("|")
  const active = skillsByIdsInFlight.get(cacheKey)
  if (active) return active

  const request = fetchSkillsFull(undefined, undefined, unique).finally(() => {
    if (skillsByIdsInFlight.get(cacheKey) === request) skillsByIdsInFlight.delete(cacheKey)
  })
  skillsByIdsInFlight.set(cacheKey, request)
  return request
}

type SaveSkillPayload = {
  id: string; created_by: string; creator_tag?: string | null; name: string; description: string
  source: "core" | "item"; stat_a: string; stat_b: string; slots: number; sp_cost: number; ep_cost: number
  modules: { id: string; module_id: string; position: number; sp_cost: number; module_restriction_id?: string | null; catalog_id?: string | null }[]
  restrictions: string[]; status?: "active" | "hidden" | "flagged" | "removed"
}

const skillSaveQueues = new Map<string, Promise<void>>()

async function performSkillSave(payload: SaveSkillPayload): Promise<void> {
  const { error: skillErr } = await supabase.from("skills").upsert({
    id: payload.id, created_by: payload.created_by, creator_tag: payload.creator_tag ?? null,
    name: payload.name, description: payload.description, content_type: "skill", source: payload.source,
    stat_a: payload.stat_a, stat_b: payload.stat_b, slots: payload.slots,
    sp_cost: payload.sp_cost, ep_cost: payload.ep_cost, status: payload.status ?? "active",
  })
  if (skillErr) throw skillErr
  const { error: deleteModulesError } = await supabase.from("skill_modules").delete().eq("skill_id", payload.id)
  if (deleteModulesError) throw deleteModulesError
  if (payload.modules.length) {
    const { error } = await supabase.from("skill_modules").insert(payload.modules.map((module) => ({
      id: module.id, skill_id: payload.id, module_id: module.module_id, position: module.position,
      sp_cost: module.sp_cost, module_restriction_id: module.module_restriction_id ?? null,
      catalog_id: module.catalog_id ?? null,
    })))
    if (error) throw error
  }

  const uniqueRestrictionIds = [...new Set(payload.restrictions.filter(Boolean))]
  const { error: deleteRestrictionsError } = await supabase.from("skill_restrictions").delete().eq("skill_id", payload.id)
  if (deleteRestrictionsError) throw deleteRestrictionsError

  // A DELETE can be silently filtered by row-level security. Check that old
  // links really disappeared before adding the replacement set, so a 409 is
  // not left as the only clue that stale relation rows remain.
  const { data: remainingRestrictions, error: verifyRestrictionsError } = await supabase
    .from("skill_restrictions")
    .select("restriction_id")
    .eq("skill_id", payload.id)
  if (verifyRestrictionsError) throw verifyRestrictionsError
  const wantedRestrictions = new Set(uniqueRestrictionIds)
  const staleRestriction = (remainingRestrictions ?? []).find((row: { restriction_id: string }) => !wantedRestrictions.has(row.restriction_id))
  if (staleRestriction) {
    throw new Error("Existing skill restrictions could not be cleared. Check the DELETE policy for skill_restrictions.")
  }

  if (uniqueRestrictionIds.length) {
    const { error } = await supabase.from("skill_restrictions").upsert(
      uniqueRestrictionIds.map((restrictionId) => ({ skill_id: payload.id, restriction_id: restrictionId })),
      { onConflict: "skill_id,restriction_id", ignoreDuplicates: true },
    )
    if (error) throw error
  }
  localStorage.removeItem(CACHE_KEY)
}

/** Serializes relation replacement for a single skill and makes retries idempotent. */
export async function saveSkill(payload: SaveSkillPayload): Promise<void> {
  const previous = skillSaveQueues.get(payload.id) ?? Promise.resolve()
  const operation = previous.catch(() => undefined).then(() => performSkillSave(payload))
  skillSaveQueues.set(payload.id, operation)
  try {
    await operation
  } finally {
    if (skillSaveQueues.get(payload.id) === operation) skillSaveQueues.delete(payload.id)
  }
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
