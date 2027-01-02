import { supabase } from "../db/Supabase"
import type { Skill, SkillModule, SkillWithModules, Module } from "../types/Types"
import { fetchModulesByIds } from "./ModuleService"
import { resolveItemModuleVariant, resolveModuleVariant } from "./moduleVariants"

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
  const skillById = Object.fromEntries(skills.map((skill) => [skill.id, skill])) as Record<string, Skill>
  const modulesBySkill: Record<string, (SkillModule & { module: Module })[]> = {}
  for (const relation of relations as any[]) {
    const base = baseById[relation.module_id]
    if (!base) continue
    const savedCatalogId = relation.catalog_id ?? null
    const owningSkill = skillById[relation.skill_id]
    // Rows written before item_variant existed were Item-source skills and used
    // the Item overlay for every slot. Preserve that behavior as a fallback.
    const itemVariant = relation.item_variant === undefined
      ? owningSkill?.source === "item"
      : Boolean(relation.item_variant)
    const catalogId = itemVariant ? null : savedCatalogId ?? base.origin_catalog_id ?? null
    const module = itemVariant
      ? resolveItemModuleVariant(base)
      : resolveModuleVariant(base, catalogId)
    const entry: SkillModule & { module: Module } = {
      id: relation.id, skill_id: relation.skill_id, module_id: relation.module_id,
      position: relation.position, sp_cost: relation.sp_cost,
      module_restriction_id: relation.module_restriction_id,
      catalog_id: itemVariant ? null : catalogId,
      item_variant: itemVariant,
      module,
    }
    ;(modulesBySkill[relation.skill_id] ??= []).push(entry)
  }
  const restrictionsBySkill: Record<string, string[]> = {}
  for (const relation of restrictionsRes.data ?? []) (restrictionsBySkill[relation.skill_id] ??= []).push(relation.restriction_id)
  return skills.map((skill) => {
    const slots: (SkillModule & { module: Module })[] = []
    for (const relation of modulesBySkill[skill.id] ?? []) slots[relation.position] = relation
    for (let i = 0; i < skill.slots; i++) if (!slots[i]) slots[i] = null as any
    return { ...skill, modules: slots, restriction_ids: [...new Set(restrictionsBySkill[skill.id] ?? [])] }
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
  modules: { id: string; module_id: string; position: number; sp_cost: number; module_restriction_id?: string | null; catalog_id?: string | null; item_variant?: boolean }[]
  restrictions: string[]; status?: "active" | "hidden" | "flagged" | "removed"
}

const skillSaveQueues = new Map<string, Promise<void>>()

/**
 * Replace a skill's restriction links without upserting rows that may still
 * exist because a DELETE was filtered by RLS. The previous upsert sent
 * on_conflict=skill_id,restriction_id even when the row had not been removed,
 * resulting in a 409. Existing desired rows are retained; missing desired rows
 * are inserted only after stale rows have been ruled out.
 */
async function replaceSkillRestrictions(skillId: string, restrictionIds: string[]): Promise<void> {
  const desiredIds = [...new Set(restrictionIds.filter(Boolean))]
  const desiredSet = new Set(desiredIds)

  const { error: deleteError } = await supabase
    .from("skill_restrictions")
    .delete()
    .eq("skill_id", skillId)
  if (deleteError) throw deleteError

  const readCurrent = async () => {
    const { data, error } = await supabase
      .from("skill_restrictions")
      .select("restriction_id")
      .eq("skill_id", skillId)
    if (error) throw error
    return [...new Set((data ?? []).map((row: { restriction_id: string }) => row.restriction_id))]
  }

  let currentIds = await readCurrent()
  const staleIds = currentIds.filter((id) => !desiredSet.has(id))
  if (staleIds.length) {
    throw new Error(`Could not replace the restrictions for this skill. The existing restriction links (${staleIds.join(", ")}) were not removed; check the DELETE policy for skill_restrictions.`)
  }

  const missingIds = desiredIds.filter((id) => !currentIds.includes(id))
  for (const restrictionId of missingIds) {
    const { error: insertError } = await supabase.from("skill_restrictions").insert({
      skill_id: skillId,
      restriction_id: restrictionId,
    })
    // A concurrent device may have inserted this exact relationship after our
    // read. PostgreSQL 23505 confirms that the unique relationship already
    // exists; treat that one relationship as an idempotent success.
    if (insertError && insertError.code !== "23505") throw insertError
  }

  currentIds = await readCurrent()
  const missingAfterSave = desiredIds.filter((id) => !currentIds.includes(id))
  const staleAfterSave = currentIds.filter((id) => !desiredSet.has(id))
  if (missingAfterSave.length || staleAfterSave.length) {
    throw new Error("The saved skill restrictions do not match the selected restrictions. Check the skill_restrictions table permissions and unique constraints.")
  }
}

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
    const supabaseClient = supabase as any
    const { error } = await supabaseClient.from("skill_modules").insert(payload.modules.map((module) => {
      // Older callers that create Item-source skills without an explicit slot
      // version retain the historical Item-overlay default. SkillEditor passes
      // true/false explicitly so mixed Item/constellation skills remain intact.
      const itemVariant = module.item_variant ?? (payload.source === "item")
      return {
        id: module.id, skill_id: payload.id, module_id: module.module_id, position: module.position,
        sp_cost: module.sp_cost, module_restriction_id: module.module_restriction_id ?? null,
        catalog_id: itemVariant ? null : module.catalog_id ?? null,
        item_variant: itemVariant,
      }
    }))
    if (error) throw error
  }

  await replaceSkillRestrictions(payload.id, payload.restrictions)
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
