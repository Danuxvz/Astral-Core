import { db } from "../db/Dexie"
import type {
  AstralCore,
  Catalog,
  Character,
  CharacterModule,
  CharacterPerk,
  LocalContent,
} from "../types/Types"
import { fetchModulesByIds } from "../services/ModuleService"
import { fetchAstralCores } from "../services/AstralCoreService"
import { fetchCatalogs } from "../services/CatalogService"
import { fetchPerksByIds } from "../services/PerkService"
import { markDirty } from "./syncHelper"
import { ensureCharacterStatTreeRootRewards } from "../services/CharacterStatTreeService"

export interface InitialAstralCoreAssignment {
  core: AstralCore
  catalog: Catalog
  /** Modules granted when this core is selected during character creation. */
  creationModuleIds: string[]
  /** Modules granted by the core's "Recompensas al desbloquear" configuration. */
  unlockModuleIds: string[]
  /** Perk granted by the core's "Recompensas al desbloquear" configuration. */
  unlockPerkId: string | null
}

export async function resolveInitialAstralCore(coreId: string): Promise<InitialAstralCoreAssignment> {
  let core = await db.astral_cores.get(coreId)
  if (!core) {
    await fetchAstralCores()
    core = await db.astral_cores.get(coreId)
  }
  if (!core) throw new Error("The selected Astral Core could not be found. Reload the catalog and try again.")
  if (!core.catalog_id) throw new Error("The selected Astral Core is not assigned to a constellation.")

  let catalog = await db.catalogs.get(core.catalog_id)
  if (!catalog) {
    await fetchCatalogs()
    catalog = await db.catalogs.get(core.catalog_id)
  }
  if (!catalog) throw new Error("The constellation for this Astral Core could not be found. Reload the catalog and try again.")

  const rewards = core.unlock_rewards_config
  return {
    core,
    catalog,
    creationModuleIds: [...new Set(rewards?.creation_module_ids ?? [])],
    unlockModuleIds: [...new Set(rewards?.unlock_module_ids ?? [])],
    unlockPerkId: rewards?.unlock_perk_id ?? null,
  }
}

/** Resolve and cache all configured starting rewards before creating inventory links. */
export async function ensureInitialAstralCoreRewardDefinitions(
  assignment: InitialAstralCoreAssignment,
): Promise<InitialAstralCoreAssignment> {
  const moduleIds = [...new Set([...assignment.creationModuleIds, ...assignment.unlockModuleIds])]
  let availableModuleIds = new Set<string>(moduleIds)

  if (moduleIds.length > 0) {
    const modules = await fetchModulesByIds(moduleIds, true)
    availableModuleIds = new Set(modules.map((module) => module.id))

    const missingCreationIds = assignment.creationModuleIds.filter((id) => !availableModuleIds.has(id))
    const missingUnlockIds = assignment.unlockModuleIds.filter((id) => !availableModuleIds.has(id))
    const missingIds = [...new Set([...missingCreationIds, ...missingUnlockIds])]

    if (missingIds.length > 0) {
      // Reward configurations store module UUIDs only. If a module was deleted or
      // recreated with a new UUID, there is no safe way to infer its replacement.
      // Keep valid rewards and skip stale references rather than blocking character creation.
      console.warn(
        `[Starting Astral Core] ${assignment.core.name} has ${missingIds.length} unavailable module reward(s). ` +
        `They will be skipped until the reward configuration is updated.`,
        {
          creationModuleIds: missingCreationIds,
          unlockModuleIds: missingUnlockIds,
        },
      )
    }
  }

  if (assignment.unlockPerkId) {
    const perks = await fetchPerksByIds([assignment.unlockPerkId])
    if (!perks.some((perk) => perk.id === assignment.unlockPerkId)) {
      throw new Error("The starting Astral Core's unlock perk could not be found in the Perks catalog. Check its reward configuration.")
    }
  }

  return {
    ...assignment,
    creationModuleIds: assignment.creationModuleIds.filter((id) => availableModuleIds.has(id)),
    unlockModuleIds: assignment.unlockModuleIds.filter((id) => availableModuleIds.has(id)),
  }
}

function makeInitialCoreModuleRows(
  characterId: string,
  assignment: InitialAstralCoreAssignment,
  existingModules: CharacterModule[] = [],
): LocalContent<CharacterModule>[] {
  const existingKeys = new Set(existingModules.map((entry) => {
    const catalogId = entry.catalog_id ?? (entry.source === "catalog" ? entry.source_id : null)
    return catalogId ? `${catalogId}::${entry.module_id}` : null
  }).filter((key): key is string => Boolean(key)))

  const rewardModuleIds = [...new Set([...assignment.creationModuleIds, ...assignment.unlockModuleIds])]
  return rewardModuleIds
    .filter((moduleId) => !existingKeys.has(`${assignment.catalog.id}::${moduleId}`))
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

function makeInitialCorePerkRows(
  characterId: string,
  assignment: InitialAstralCoreAssignment,
  existingPerks: CharacterPerk[] = [],
): LocalContent<CharacterPerk>[] {
  const perkId = assignment.unlockPerkId
  if (!perkId) return []

  const existing = existingPerks.find((entry) => entry.perk_id === perkId)
  if (existing) {
    const alreadyFree = Number(existing.level_cost ?? 0) === 0 &&
      existing.catalog_id === assignment.catalog.id &&
      existing.astral_core_id === assignment.core.id
    if (alreadyFree) return []

    return [markDirty({
      ...existing,
      catalog_id: assignment.catalog.id,
      astral_core_id: assignment.core.id,
      level_cost: 0,
    })]
  }

  return [markDirty({
    id: crypto.randomUUID(),
    character_id: characterId,
    perk_id: perkId,
    catalog_id: assignment.catalog.id,
    astral_core_id: assignment.core.id,
    // Unlock rewards are automatic: they do not spend CG or constellation levels.
    level_cost: 0,
  })]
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

/** Assigns a starting core to a legacy character and grants both configured reward sets once. */
/**
 * Idempotently backfills both reward groups for characters created before the
 * starting-core unlock rewards were wired into character creation. Safe to run
 * whenever the Self Core is opened.
 */
export async function ensureCharacterInitialAstralCoreRewards(
  characterId: string,
): Promise<{ modulesAdded: number; perksAdded: number }> {
  const character = await db.characters.get(characterId)
  const coreId = character?.initial_astral_core_id
  if (!character || !coreId) return { modulesAdded: 0, perksAdded: 0 }

  const assignment = await ensureInitialAstralCoreRewardDefinitions(
    (await getInitialAstralCoreFields(coreId)).assignment,
  )

  return db.transaction(
    "rw",
    [db.characters, db.character_modules, db.character_perks],
    async () => {
      const currentCharacter = await db.characters.get(characterId)
      if (!currentCharacter || currentCharacter.initial_astral_core_id !== coreId) {
        return { modulesAdded: 0, perksAdded: 0 }
      }

      const [existingModules, existingPerks] = await Promise.all([
        db.character_modules.where({ character_id: characterId }).toArray(),
        db.character_perks.where({ character_id: characterId }).toArray(),
      ])
      const moduleRows = makeInitialCoreModuleRows(characterId, assignment, existingModules)
      const perkRows = makeInitialCorePerkRows(characterId, assignment, existingPerks)
      if (moduleRows.length) await db.character_modules.bulkPut(moduleRows)
      if (perkRows.length) await db.character_perks.bulkPut(perkRows)
      return { modulesAdded: moduleRows.length, perksAdded: perkRows.length }
    },
  )
}

export async function assignInitialAstralCoreToCharacter(
  characterId: string,
  coreId: string,
): Promise<void> {
  const { initial_astral_core_id, alignment_catalog_id, alignment_position, assignment } =
    await getInitialAstralCoreFields(coreId)
  const resolvedAssignment = await ensureInitialAstralCoreRewardDefinitions(assignment)

  await db.transaction(
    "rw",
    [db.characters, db.character_modules, db.character_perks],
    async () => {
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

      const [existingModules, existingPerks] = await Promise.all([
        db.character_modules.where({ character_id: characterId }).toArray(),
        db.character_perks.where({ character_id: characterId }).toArray(),
      ])
      const moduleRows = makeInitialCoreModuleRows(characterId, resolvedAssignment, existingModules)
      const perkRows = makeInitialCorePerkRows(characterId, resolvedAssignment, existingPerks)
      if (moduleRows.length) await db.character_modules.bulkPut(moduleRows)
      if (perkRows.length) await db.character_perks.bulkPut(perkRows)
    },
  )

  await ensureCharacterStatTreeRootRewards(characterId)
}
