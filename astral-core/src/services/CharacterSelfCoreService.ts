import type { Table } from "dexie"
import { db } from "../db/Dexie"
import type { CharacterPerkModule, LocalContent } from "../types/Types"
import { markDirty } from "../manager/syncHelper"

type PerkModuleRow = LocalContent<CharacterPerkModule>

function perkModuleTable(): Table<PerkModuleRow> {
  return db.table("character_perk_modules") as Table<PerkModuleRow>
}

async function queueDelete(id: string): Promise<void> {
  await db.sync_queue.add({
    id: crypto.randomUUID(),
    table: "character_perk_modules",
    entity_id: id,
    action: "delete",
    created_at: new Date().toISOString(),
  })
}

/** Loads a character's perk module slots and prunes slots whose owning perk has been removed. */
export async function loadCharacterPerkModules(
  characterId: string,
  ownedPerkIds: Set<string>,
): Promise<CharacterPerkModule[]> {
  const table = perkModuleTable()
  const [rows, ownedModules] = await Promise.all([
    table.where("character_id").equals(characterId).toArray(),
    db.character_modules.where({ character_id: characterId }).toArray(),
  ])
  const ownedModuleIds = new Set(ownedModules.map((entry) => entry.id))
  const ownedCatalogModuleIds = new Set(ownedModules.map((entry) => entry.module_id))
  const valid: CharacterPerkModule[] = []
  for (const row of rows) {
    const perkStillOwned = ownedPerkIds.has(row.character_perk_id)
    // A slot may only refer to a copy currently present in the character's
    // inventory. Do not silently switch to another catalog copy if the exact
    // selected copy has been removed: let the user pick the replacement.
    const moduleStillOwned = row.character_module_id
      ? ownedModuleIds.has(row.character_module_id)
      : ownedCatalogModuleIds.has(row.module_id)
    if (!perkStillOwned || !moduleStillOwned) {
      await table.delete(row.id)
      await queueDelete(row.id)
      continue
    }
    valid.push(row)
  }
  return valid.sort((a, b) => a.character_perk_id.localeCompare(b.character_perk_id) || a.position - b.position)
}

/** Upserts one module slot while preserving its local/remote identity. */
export async function saveCharacterPerkModule(input: {
  characterId: string
  characterPerkId: string
  moduleId: string
  characterModuleId: string
  position: number
}): Promise<CharacterPerkModule> {
  const table = perkModuleTable()
  const existing = await table.where("character_perk_id").equals(input.characterPerkId)
    .and((row) => row.position === input.position)
    .first()
  const row: PerkModuleRow = markDirty({
    id: existing?.id ?? crypto.randomUUID(),
    character_id: input.characterId,
    character_perk_id: input.characterPerkId,
    module_id: input.moduleId,
    character_module_id: input.characterModuleId,
    position: input.position,
  })
  await table.put(row)
  return row
}

export async function removeCharacterPerkModule(id: string): Promise<void> {
  const table = perkModuleTable()
  const existing = await table.get(id)
  if (!existing) return
  await table.delete(id)
  await queueDelete(id)
}

/** Only Ineficiente doubles SP, and only on the skill carrying that restriction. */
export function getCharacterSkillSPMultiplier(
  restrictionIds: string[],
  restrictionDefinitions: { id: string; name: string }[],
): number
/**
 * Compatibility overload for older callers that only know the character's
 * owned perks. Ownership alone cannot establish that a particular skill has
 * Ineficiente, so this legacy shape deliberately returns the neutral value.
 */
export function getCharacterSkillSPMultiplier(
  ownedPerks: { perk_id: string }[],
  perkDefinitions: { id: string; perk_type: string }[],
): number
export function getCharacterSkillSPMultiplier(
  restrictionIdsOrOwnedPerks: string[] | { perk_id: string }[],
  restrictionDefinitionsOrPerks: { id: string; name: string }[] | { id: string; perk_type: string }[],
): number {
  if (restrictionIdsOrOwnedPerks.length === 0 || typeof restrictionIdsOrOwnedPerks[0] !== "string") return 1

  const selectedIds = new Set(restrictionIdsOrOwnedPerks as string[])
  const definitions = restrictionDefinitionsOrPerks as { id: string; name: string }[]
  const hasIneficiente = definitions.some((restriction) => {
    if (!selectedIds.has(restriction.id)) return false
    const normalizedName = restriction.name
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .toLowerCase()
    return normalizedName === "ineficiente"
  })
  return hasIneficiente ? 2 : 1
}
