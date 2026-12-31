import type { CharacterFullData } from "./CharacterStore"
import type { CharacterPerkModule, Module, Perk, SkillRestrictionDef, SkillWithModules } from "../types/Types"
import { getSkillModuleEpCost, getSkillStatRequirements } from "../services/skillModuleRules"
import { resolveModuleVariant } from "../services/moduleVariants"
import { getCharacterPerkRestrictionId } from "./characterPerkRestriction"

export interface CharacterSkillDefinitionMap { [skillId: string]: SkillWithModules }
export function normalizePerkName(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "")
}
function getModuleSlotTarget(perk: Perk): string {
  const name = normalizePerkName(perk.name)
  if (name.includes("gimmickset")) return "gimmick-set"
  if (name.includes("gimmickdraw")) return "gimmick-draw"
  if (name.includes("transformacion")) return "transformacion"
  if (name.includes("gimmick")) return "gimmick"
  if (name.includes("scope")) return "scope"
  return name
}
function targetsSamePerk(target: string, perk: Perk): boolean {
  const targetKey = normalizePerkName(target.replace(/-/g, " "))
  const perkKey = getModuleSlotTarget(perk)
  if (targetKey === "gimmickset") return perkKey === "gimmick-set"
  if (targetKey === "gimmick") return perkKey === "gimmick"
  if (targetKey === "gimmickdraw") return perkKey === "gimmick-draw"
  return perkKey === targetKey || (targetKey.length > 0 && perkKey.includes(targetKey))
}
export function getPerkModuleSlotCount(target: Perk, allPerks: Perk[], selectedRestriction?: { slots_bonus?: number | null } | null): number {
  if (target.perk_type !== "Perk") return 0
  const targetKey = getModuleSlotTarget(target)
  if (targetKey === "gimmick-set") return 0
  const isGimmick = targetKey === "gimmick" || targetKey === "gimmick-draw"
  const base = isGimmick ? 1 : Math.max(0, Math.trunc(Number(target.slots_bonus ?? 0) || 0))
  const explicitBonus = allPerks.reduce((sum, perk) => {
    if (perk.id === target.id || getModuleSlotTarget(perk) === "gimmick-set" || !perk.module_slots_target) return sum
    return targetsSamePerk(perk.module_slots_target, target) ? sum + Math.trunc(Number(perk.module_slots_bonus ?? 0) || 0) : sum
  }, 0)
  const legacyBonus = allPerks.reduce((sum, perk) => {
    if (perk.id === target.id) return sum
    return targetKey === "transformacion" && normalizePerkName(perk.name) === "bendiciondelaluna" ? sum + 1 : sum
  }, 0)
  const hasGimmickSet = isGimmick && allPerks.some((perk) => getModuleSlotTarget(perk) === "gimmick-set")
  const restrictionGrantsAdditionalSlot = Number(selectedRestriction?.slots_bonus ?? 0) >= 2
  return Math.max(0, base + explicitBonus + legacyBonus + (hasGimmickSet && restrictionGrantsAdditionalSlot ? 1 : 0))
}
export interface PerkGrantedSkill { perkId: string; skill: SkillWithModules }

export function buildPerkGrantedSkills(input: { data: CharacterFullData; perks: Perk[]; perkModuleRows: CharacterPerkModule[]; modulesById: Record<string, Module>; restrictionDefinitions?: SkillRestrictionDef[] }): PerkGrantedSkill[] {
  const { data, perks, perkModuleRows, modulesById, restrictionDefinitions = [] } = input
  const perkById = new Map(perks.map((perk) => [perk.id, perk]))
  const allOwnedPerkDefinitions = data.perks.map((entry) => perkById.get(entry.perk_id)).filter((entry): entry is Perk => Boolean(entry))
  const results: PerkGrantedSkill[] = []
  for (const owned of data.perks) {
    const perk = perkById.get(owned.perk_id)
    if (!perk || perk.perk_type !== "Perk") continue
    const selectedRestrictionId = getCharacterPerkRestrictionId(owned)
    const selectedRestriction = selectedRestrictionId
      ? allOwnedPerkDefinitions.find((candidate) => candidate.id === selectedRestrictionId && candidate.perk_type === "Restricción")
        ?? restrictionDefinitions.find((candidate) => candidate.id === selectedRestrictionId)
        ?? null
      : null
    const slotCount = getPerkModuleSlotCount(perk, allOwnedPerkDefinitions, selectedRestriction)
    if (slotCount <= 0) continue
    const rows = perkModuleRows.filter((row) => row.character_perk_id === owned.id).sort((a,b) => a.position-b.position)
    if (!rows.length) continue
    const slots = Array.from({ length: slotCount }, (_, position) => {
      const row = rows.find((entry) => entry.position === position)
      const base = row ? modulesById[row.module_id] : undefined
      if (!row || !base) return null
      const ownership = row.character_module_id
        ? data.modules.find((entry) => entry.id === row.character_module_id)
        : data.modules.find((entry) => entry.module_id === row.module_id &&
          (entry.catalog_id ?? (entry.source === "catalog" ? entry.source_id ?? null : null)) === (row.catalog_id ?? null))
      const catalogId = row.catalog_id ?? ownership?.catalog_id
        ?? (ownership?.source === "catalog" ? ownership.source_id ?? null : null)
        ?? null
      const module = resolveModuleVariant(base, catalogId)
      return { id: row.id, skill_id: `perk-skill:${owned.id}`, module_id: row.module_id, position, sp_cost: module.tier, catalog_id: catalogId, module }
    })
    const slotModules = slots.map((slot) => slot?.module ?? null)
    const requirements = getSkillStatRequirements(slotModules)
    const skill: SkillWithModules = {
      id: `perk-skill:${owned.id}`, created_by: data.character.created_by, creator_tag: data.character.creator_tag,
      name: perk.name, description: "", contentType: "skill", source: "core",
      stat_a: requirements[0] ?? "mig", stat_b: requirements[1] ?? "dex", slots: slotCount,
      spCost: 0, epCost: Math.round(getSkillModuleEpCost(slotModules) * 100) / 100,
      modules: slots as SkillWithModules["modules"], restriction_ids: selectedRestrictionId ? [selectedRestrictionId] : [],
    }
    results.push({ perkId: owned.id, skill })
  }
  return results
}

export function buildCharacterSkillView(input: { characterSkillId: string; definition: SkillWithModules; data: CharacterFullData; modulesById: Record<string, Module> }): SkillWithModules {
  const { characterSkillId, definition, data, modulesById } = input
  const links = data.skillModules.filter((link) => link.character_skill_id === characterSkillId).sort((a,b) => a.position-b.position)
  const restrictionIds = data.skillRestrictions.filter((link) => link.character_skill_id === characterSkillId).map((link) => link.restriction_id)
  const characterSkill = data.skills.find((skill) => skill.id === characterSkillId)
  const invocationOptions = {
    invocation_inherit_stats: Boolean(characterSkill?.invocation_inherit_stats),
    invocation_inherit_skills: Boolean(characterSkill?.invocation_inherit_skills),
  }
  if (!links.length) return { ...definition, ...invocationOptions, spCost: Number(characterSkill?.sp_cost ?? definition.spCost), restriction_ids: restrictionIds.length ? restrictionIds : definition.restriction_ids }
  const slotCount = Math.max(definition.slots, links.reduce((max,link) => Math.max(max,link.position+1),0))
  const modules = Array.from({ length: slotCount }, (_, position) => {
    const link = links.find((entry) => entry.position === position)
    const base = link ? modulesById[link.module_id] : undefined
    if (!link || !base) return null
    const module = resolveModuleVariant(base, link.catalog_id ?? null)
    return { id: link.id, skill_id: definition.id, module_id: link.module_id, position, sp_cost: link.sp_cost, module_restriction_id: link.module_restriction_id, catalog_id: link.catalog_id ?? null, module }
  })
  return { ...definition, ...invocationOptions, spCost: Number(characterSkill?.sp_cost ?? definition.spCost), slots: slotCount, modules: modules as SkillWithModules["modules"], restriction_ids: restrictionIds }
}
