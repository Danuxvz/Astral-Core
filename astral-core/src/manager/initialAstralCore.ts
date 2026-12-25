import { db } from "../db/Dexie"
import type { AstralCore, Catalog, Character, CharacterModule, LocalContent } from "../types/Types"
import { markDirty } from "./syncHelper"
import { ensureCharacterStatTreeRootRewards } from "../services/CharacterStatTreeService"

export interface InitialAstralCoreAssignment {
  core: AstralCore
  catalog: Catalog
  creationModuleIds: string[]
}

export async function resolveInitialAstralCore(coreId: string): Promise<InitialAstralCoreAssignment> {
  const core = await db.astral_cores.get(coreId)
  if (!core) throw new Error("The selected Astral Core could not be found. Reload the catalog and try again.")
  if (!core.catalog_id) throw new Error("The selected Astral Core is not assigned to a constellation.")

  const catalog = await db.catalogs.get(core.catalog_id)
  if (!catalog) throw new Error("The constellation for this Astral Core could not be found. Reload the catalog and try again.")

  return {
    core,
    catalog,
    creationModuleIds: [...new Set(core.unlock_rewards_config?.creation_module_ids ?? [])],
  }
}

function makeCreationModules(
  characterId: string,
  assignment: InitialAstralCoreAssignment,
  existingModuleKeys: Set<string> = new Set(),
): LocalContent<CharacterModule>[] {
  return assignment.creationModuleIds
    .filter((moduleId) => !existingModuleKeys.has(`${assignment.catalog.id}::${moduleId}`))
    .map((moduleId) => markDirty({
      id: crypto.randomUUID(),
      character_id: characterId,
      module_id: moduleId,
      source: "catalog" as const,
      source_id: assignment.catalog.id,
      catalog_id: assignment.catalog.id,
      purchase_cost: 0,
      is_purchase: false,
    }))
}

export async function getInitialAstralCoreFields(coreId: string) {
  const assignment = await resolveInitialAstralCore(coreId)
  return {
    initial_astral_core_id: assignment.core.id,
    alignment_catalog_id: assignment.catalog.id,
    alignment_position: assignment.catalog.alignment_position ?? null,
    assignment,
  }
}

/** Assigns a starting core to a legacy character and grants its creation modules once. */
export async function assignInitialAstralCoreToCharacter(
  characterId: string,
  coreId: string,
): Promise<void> {
  const { initial_astral_core_id, alignment_catalog_id, alignment_position, assignment } =
    await getInitialAstralCoreFields(coreId)

  await db.transaction("rw", db.characters, db.character_modules, async () => {
    const character = await db.characters.get(characterId)
    if (!character) throw new Error("Character not found.")
    if (character.initial_astral_core_id) {
      throw new Error("This character already has an initial Astral Core assigned.")
    }

    const updatedCharacter: LocalContent<Character> = markDirty({
      ...character,
      initial_astral_core_id,
      alignment_catalog_id,
      alignment_position,
    })
    await db.characters.put(updatedCharacter)

    const existing = await db.character_modules.where({ character_id: characterId }).toArray()
    const existingKeys = new Set(existing.map((entry) => {
      const catalogId = entry.catalog_id ?? (entry.source === "catalog" ? entry.source_id : null)
      return catalogId ? `${catalogId}::${entry.module_id}` : null
    }).filter((key): key is string => Boolean(key)))
    const creationModules = makeCreationModules(characterId, assignment, existingKeys)
    if (creationModules.length) await db.character_modules.bulkPut(creationModules)
  })

  await ensureCharacterStatTreeRootRewards(characterId)
}
