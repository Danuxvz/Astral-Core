import type {
  CharacterFullData,
} from "./CharacterStore"
import type {
  CharacterPerkModule,
  Module,
  Perk,
  SkillWithModules,
} from "../types/Types"
import { getSkillModuleEpCost, getSkillStatRequirements } from "../services/skillModuleRules"

export interface CharacterSkillDefinitionMap {
  [skillId: string]: SkillWithModules
}

export function normalizePerkName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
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

/**
 * Keeps the slot rules in the Self Core and Skills tab consistent.
 * Gimmick Set is a dedicated perk rule: it grants one additional effect slot
 * only to a Gimmick whose own selected restriction has at least +2 slots.
 */
export function getPerkModuleSlotCount(
  target: Perk,
  allPerks: Perk[],
  selectedRestriction?: Perk | null,
): number {
  if (target.perk_type !== "Perk") return 0
  const targetKey = getModuleSlotTarget(target)
  if (targetKey === "gimmick-set") return 0

  const isGimmick = targetKey === "gimmick" || targetKey === "gimmick-draw"
  const base = isGimmick
    ? 1
    : Math.max(0, Math.trunc(Number(target.slots_bonus ?? 0) || 0))

  const explicitBonus = allPerks.reduce((sum, perk) => {
    if (perk.id === target.id || getModuleSlotTarget(perk) === "gimmick-set" || !perk.module_slots_target) return sum
    if (!targetsSamePerk(perk.module_slots_target, target)) return sum
    return sum + Math.trunc(Number(perk.module_slots_bonus ?? 0) || 0)
  }, 0)

  const legacyBonus = allPerks.reduce((sum, perk) => {
    if (perk.id === target.id) return sum
    const bonusName = normalizePerkName(perk.name)
    if (targetKey === "transformacion" && bonusName === "bendiciondelaluna") return sum + 1
    return sum
  }, 0)

  const hasGimmickSet = isGimmick && allPerks.some((perk) => getModuleSlotTarget(perk) === "gimmick-set")
  const restrictionGrantsAdditionalSlot = selectedRestriction?.perk_type === "Restricción" &&
    Number(selectedRestriction.slots_bonus ?? 0) >= 2
  const gimmickSetBonus = hasGimmickSet && restrictionGrantsAdditionalSlot ? 1 : 0

  return Math.max(0, base + explicitBonus + legacyBonus + gimmickSetBonus)
}

export interface PerkGrantedSkill {
  perkId: string
  skill: SkillWithModules
}

/** Builds read-only skill cards from module slots assigned to acquired perks. */
export function buildPerkGrantedSkills(input: {
  data: CharacterFullData
  perks: Perk[]
  perkModuleRows: CharacterPerkModule[]
  modulesById: Record<string, Module>
}): PerkGrantedSkill[] {
  const { data, perks, perkModuleRows, modulesById } = input
  const perkById = new Map(perks.map((perk) => [perk.id, perk]))
  const allOwnedPerkDefinitions = data.perks
    .map((entry) => perkById.get(entry.perk_id))
    .filter((entry): entry is Perk => Boolean(entry))
  const results: PerkGrantedSkill[] = []

  for (const owned of data.perks) {
    const perk = perkById.get(owned.perk_id)
    if (!perk || perk.perk_type !== "Perk") continue
    const selectedRestriction = owned.selected_restriction_id
      ? allOwnedPerkDefinitions.find((candidate) =>
          candidate.id === owned.selected_restriction_id && candidate.perk_type === "Restricción",
        ) ?? null
      : null
    const slotCount = getPerkModuleSlotCount(perk, allOwnedPerkDefinitions, selectedRestriction)
    if (slotCount <= 0) continue

    const rows = perkModuleRows
      .filter((row) => row.character_perk_id === owned.id)
      .sort((a, b) => a.position - b.position)
    if (rows.length === 0) continue

    const slots = Array.from({ length: slotCount }, (_, position) => {
      const row = rows.find((entry) => entry.position === position)
      const module = row ? modulesById[row.module_id] : undefined
      if (!row || !module) return null
      return {
        id: row.id,
        skill_id: `perk-skill:${owned.id}`,
        module_id: row.module_id,
        position,
        sp_cost: module.tier,
        module,
      }
    })
    const modules = slots.map((slot) => slot?.module ?? null)
    const requirements = getSkillStatRequirements(modules)
    const skill: SkillWithModules = {
      id: `perk-skill:${owned.id}`,
      created_by: data.character.created_by,
      creator_tag: data.character.creator_tag,
      name: perk.name,
      description: perk.description,
      contentType: "skill",
      source: "core",
      stat_a: requirements[0] ?? "mig",
      stat_b: requirements[1] ?? "dex",
      slots: slotCount,
      // These abilities are granted by their perk's slots; they do not consume
      // the character's SP a second time.
      spCost: 0,
      epCost: Math.round(getSkillModuleEpCost(modules) * 100) / 100,
      modules: slots as SkillWithModules["modules"],
      restriction_ids: owned.selected_restriction_id ? [owned.selected_restriction_id] : [],
    }
    results.push({ perkId: owned.id, skill })
  }

  return results
}

/** Combines a skill definition with the modules and restrictions owned by one character skill. */
export function buildCharacterSkillView(input: {
  characterSkillId: string
  definition: SkillWithModules
  data: CharacterFullData
  modulesById: Record<string, Module>
}): SkillWithModules {
  const { characterSkillId, definition, data, modulesById } = input
  const links = data.skillModules
    .filter((link) => link.character_skill_id === characterSkillId)
    .sort((a, b) => a.position - b.position)
  const restrictionIds = data.skillRestrictions
    .filter((link) => link.character_skill_id === characterSkillId)
    .map((link) => link.restriction_id)

  // Legacy character skills may not yet have their own slot rows. Their
  // original Compendium definition remains a useful display fallback.
  if (links.length === 0) return { ...definition, spCost: Number(data.skills.find((skill) => skill.id === characterSkillId)?.sp_cost ?? definition.spCost), restriction_ids: restrictionIds.length ? restrictionIds : definition.restriction_ids }

  const slotCount = Math.max(definition.slots, links.reduce((max, link) => Math.max(max, link.position + 1), 0))
  const modules = Array.from({ length: slotCount }, (_, position) => {
    const link = links.find((entry) => entry.position === position)
    const module = link ? modulesById[link.module_id] : undefined
    if (!link || !module) return null
    return {
      id: link.id,
      skill_id: definition.id,
      module_id: link.module_id,
      position,
      sp_cost: link.sp_cost,
      module_restriction_id: link.module_restriction_id,
      module,
    }
  })
  return { ...definition, spCost: Number(data.skills.find((skill) => skill.id === characterSkillId)?.sp_cost ?? definition.spCost), slots: slotCount, modules: modules as SkillWithModules["modules"], restriction_ids: restrictionIds }
}
