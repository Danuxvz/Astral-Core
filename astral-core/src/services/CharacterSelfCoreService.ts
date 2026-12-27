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

/** A skill's SP multiplier depends only on its selected restriction set. */
function normalizeRestrictionName(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "")
}

export function getSkillSPMultiplier(
  restrictionIds: string[],
  restrictionDefinitions: { id: string; name: string }[],
): number {
  const selected = new Set(restrictionIds)
  return restrictionDefinitions.some((definition) =>
    selected.has(definition.id) && normalizeRestrictionName(definition.name) === "ineficiente",
  ) ? 2 : 1
}

/**
 * Compatibility helper used by CharacterSummary. Its current call site passes
 * the individual skill's selected restriction IDs, so unrelated restrictions
 * owned by the character cannot increase that skill's SP cost. An overload for
 * older character-level call sites is retained to avoid breaking old screens.
 */
export function getCharacterSkillSPMultiplier(
  restrictionIds: string[],
  restrictionDefinitions: { id: string; name: string }[],
): number
export function getCharacterSkillSPMultiplier(
  ownedPerks: { perk_id: string }[],
  perkDefinitions: { id: string; perk_type: string }[],
): number
export function getCharacterSkillSPMultiplier(
  selectedOrOwned: string[] | { perk_id: string }[],
  definitions: { id: string; name?: string; perk_type?: string }[],
): number {
  if (selectedOrOwned.length === 0 || typeof selectedOrOwned[0] === "string") {
    return getSkillSPMultiplier(
      selectedOrOwned as string[],
      definitions.map((definition) => ({ id: definition.id, name: definition.name ?? "" })),
    )
  }

  const restrictedIds = new Set(
    definitions
      .filter((definition) => definition.perk_type === "Restricción")
      .map((definition) => definition.id),
  )
  return (selectedOrOwned as { perk_id: string }[])
    .some((owned) => restrictedIds.has(owned.perk_id)) ? 2 : 1
}
