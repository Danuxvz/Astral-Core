import { db } from "../db/Dexie"
import type {
  AstralCore,
  CharacterConstellationProgress,
  CharacterLaboratoryPurchaseResult,
  CharacterLaboratoryCancellationResult,
  CharacterLaboratoryClassPurchaseResult,
  CharacterLaboratoryPerkPurchaseResult,
  CharacterLaboratorySnapshot,
  CatalogStatTree,
  CharacterModule,
  CharacterPerk,
  CharacterSecondaryStats,
  LocalContent,
  Perk,
  StatModifier,
} from "../types/Types"
import { markDirty } from "../manager/syncHelper"
import { calculateCatalogItemPrice, type CatalogPricingModifier } from "./catalogPricing"

/**
 * Levels are earned by CG invested in a constellation (3 CG = 1 level).
 * Perks, restrictions, and purchased stat stars reserve levels without reducing the total level cap.
 */
export function calculateCatalogLevelsUsed(input: {
  catalogId: string
  characterPerks: CharacterPerk[]
  perks: Perk[]
  cores: AstralCore[]
  statModifiers?: StatModifier[]
  statTree?: CatalogStatTree | null
}): number {
  const perkById = new Map(input.perks.map((perk) => [perk.id, perk]))
  const coreById = new Map(input.cores.map((core) => [core.id, core]))

  const perkLevels = input.characterPerks.reduce((total, owned) => {
    const perk = perkById.get(owned.perk_id)
    const coreId = owned.astral_core_id ?? perk?.astral_core_id ?? null
    const core = coreId ? coreById.get(coreId) : undefined
    const belongsToCatalog = owned.catalog_id
      ? owned.catalog_id === input.catalogId
      : core?.catalog_id === input.catalogId
    if (!belongsToCatalog) return total

    const used = owned.level_cost ?? perk?.tier ?? 0
    return total + Math.max(0, Number(used) || 0)
  }, 0)

  const graphNodeIds = new Set((input.statTree?.nodes ?? []).map((node) => node.id))
  const purchasedStars = (input.statModifiers ?? []).filter((modifier) =>
    modifier.source_type === "stat_tree" &&
    (modifier.catalog_id === input.catalogId || graphNodeIds.has(modifier.source_id)),
  ).length

  return perkLevels + purchasedStars
}

function moduleCatalogKey(catalogId: string, moduleId: string): string {
  return `${catalogId}::${moduleId}`
}

function getCharacterModuleCatalogId(entry: CharacterModule): string | null {
  return entry.catalog_id ?? (entry.source === "catalog" ? entry.source_id ?? null : null)
}

/** Atomically spends CG, records a module in the selected catalog, and adds the CG to that constellation's level ledger. */
export async function purchaseCharacterModule(input: {
  characterId: string
  moduleId: string
  catalogId: string
  modifiers?: CatalogPricingModifier[]
}): Promise<CharacterLaboratoryPurchaseResult> {
  const { characterId, moduleId, catalogId, modifiers = [] } = input

  return db.transaction(
    "rw",
    db.characters,
    db.character_secondary_stats,
    db.character_modules,
    db.character_constellation_progress,
    db.catalogs,
    db.modules,
    async () => {
      const [character, stats, catalog, module, catalogs] = await Promise.all([
        db.characters.get(characterId),
        db.character_secondary_stats.get(characterId),
        db.catalogs.get(catalogId),
        db.modules.get(moduleId),
        db.catalogs.toArray(),
      ])

      if (!character || !stats || !catalog || !module) {
        throw new Error("Character, module, or constellation data is unavailable.")
      }
      if (!character.alignment_catalog_id) {
        throw new Error("Choose an initial Astral Core before purchasing modules.")
      }
      if (!(catalog.modules ?? []).includes(module.id)) {
        throw new Error("This module does not belong to the selected constellation.")
      }

      const ownedModules = await db.character_modules.where({ character_id: characterId }).toArray()
      if (ownedModules.some((entry) =>
        entry.module_id === module.id && getCharacterModuleCatalogId(entry) === catalogId,
      )) {
        throw new Error("This module is already owned from this constellation.")
      }

      const cost = calculateCatalogItemPrice({
        tier: module.tier,
        catalogId,
        characterAlignmentCatalogId: character.alignment_catalog_id,
        characterAlignmentPosition: character.alignment_position,
        catalogs,
        category: "module",
        modifiers,
      })
      if (cost === null || !Number.isInteger(cost) || cost < 0) {
        throw new Error("The module price could not be calculated.")
      }

      const currentCg = Number(stats.cg ?? 0)
      if (currentCg < cost) throw new Error("Not enough CG to purchase this module.")

      const existingProgress = await db.character_constellation_progress
        .where("[character_id+catalog_id]")
        .equals([characterId, catalogId])
        .first()
      const cgInvested = (existingProgress?.cg_invested ?? 0) + cost

      const updatedStats: LocalContent<CharacterSecondaryStats> = markDirty({
        ...stats,
        cg: currentCg - cost,
      })
      const learnedModule: LocalContent<CharacterModule> = markDirty({
        id: crypto.randomUUID(),
        character_id: characterId,
        module_id: module.id,
        source: "catalog",
        source_id: catalogId,
        catalog_id: catalogId,
        purchase_cost: cost,
        is_purchase: true,
      })
      const updatedProgress: LocalContent<CharacterConstellationProgress> = markDirty({
        id: existingProgress?.id ?? crypto.randomUUID(),
        character_id: characterId,
        catalog_id: catalogId,
        cg_invested: cgInvested,
      })

      await db.character_secondary_stats.put(updatedStats)
      await db.character_modules.put(learnedModule)
      await db.character_constellation_progress.put(updatedProgress)

      return {
        cost,
        cgRemaining: updatedStats.cg,
        cgInvested,
        level: Math.floor(cgInvested / 3),
      }
    },
  )
}

/**
 * Cancels only the copy acquired from the selected catalog. The character can
 * own the same module independently through another constellation.
 */
export async function cancelCharacterModulePurchase(input: {
  characterId: string
  moduleId: string
  catalogId: string
}): Promise<CharacterLaboratoryCancellationResult> {
  const { characterId, moduleId, catalogId } = input

  return db.transaction(
    "rw",
    db.character_secondary_stats,
    db.character_modules,
    db.character_constellation_progress,
    db.character_perks,
    db.perks,
    db.astral_cores,
    db.catalogs,
    db.stat_modifiers,
    db.sync_queue,
    async () => {
      const [stats, learned, catalog] = await Promise.all([
        db.character_secondary_stats.get(characterId),
        db.character_modules.where({ character_id: characterId })
          .and((entry) => entry.module_id === moduleId && getCharacterModuleCatalogId(entry) === catalogId)
          .first(),
        db.catalogs.get(catalogId),
      ])

      if (!stats || !learned) throw new Error("This module is not owned from the selected constellation.")
      const isPurchase = learned.is_purchase === true || Number(learned.purchase_cost ?? 0) > 0
      if (!isPurchase) {
        throw new Error("This module was not added through a Laboratory purchase and cannot be cancelled here.")
      }

      const refunded = Math.max(0, Math.ceil(Number(learned.purchase_cost ?? 0)))
      const existingProgress = await db.character_constellation_progress
        .where("[character_id+catalog_id]")
        .equals([characterId, catalogId])
        .first()
      const cgInvested = Math.max(0, Number(existingProgress?.cg_invested ?? 0) - refunded)
      const totalLevelsAfterRefund = Math.floor(cgInvested / 3)

      // A refund must not erase levels that have already been committed to perks or restrictions.
      const [ownedPerks, perks, cores, statModifiers] = await Promise.all([
        db.character_perks.where({ character_id: characterId }).toArray(),
        db.perks.toArray(),
        db.astral_cores.toArray(),
        db.stat_modifiers.where({ character_id: characterId }).toArray(),
      ])
      const levelsUsed = calculateCatalogLevelsUsed({
        catalogId,
        characterPerks: ownedPerks,
        perks: perks as Perk[],
        cores: cores as AstralCore[],
        statModifiers: statModifiers as StatModifier[],
        statTree: catalog?.stat_tree,
      })
      if (totalLevelsAfterRefund < levelsUsed) {
        throw new Error(`This refund would reduce the constellation to ${totalLevelsAfterRefund} levels, below the ${levelsUsed} levels already committed to perks, restrictions, and stat stars.`)
      }

      const updatedStats: LocalContent<CharacterSecondaryStats> = markDirty({
        ...stats,
        cg: Number(stats.cg ?? 0) + refunded,
      })
      await db.character_secondary_stats.put(updatedStats)

      if (existingProgress) {
        await db.character_constellation_progress.put(markDirty({
          ...existingProgress,
          cg_invested: cgInvested,
        }))
      }

      await db.character_modules.delete(learned.id)
      await db.sync_queue.add({
        id: crypto.randomUUID(),
        table: "character_modules",
        entity_id: learned.id,
        action: "delete",
        created_at: new Date().toISOString(),
      })

      return {
        refunded,
        cgRemaining: updatedStats.cg,
        cgInvested,
        level: totalLevelsAfterRefund,
      }
    },
  )
}

/** Unlocks an Astral Core class for 5 base CG (alignment-adjusted) and grants its configured unlock rewards. */
export async function purchaseCharacterCoreClass(input: {
  characterId: string
  coreId: string
  catalogId: string
  modifiers?: CatalogPricingModifier[]
}): Promise<CharacterLaboratoryClassPurchaseResult> {
  const { characterId, coreId, catalogId, modifiers = [] } = input

  return db.transaction(
    "rw",
    db.characters,
    db.character_secondary_stats,
    db.character_unlocked_cores,
    db.character_constellation_progress,
    db.character_modules,
    db.character_perks,
    db.astral_cores,
    db.catalogs,
    db.modules,
    async () => {
      const [character, stats, core, catalog, catalogs] = await Promise.all([
        db.characters.get(characterId),
        db.character_secondary_stats.get(characterId),
        db.astral_cores.get(coreId),
        db.catalogs.get(catalogId),
        db.catalogs.toArray(),
      ])
      if (!character || !stats || !core || !catalog) {
        throw new Error("Character, class, or constellation data is unavailable.")
      }
      if (core.catalog_id !== catalogId) {
        throw new Error("This class does not belong to the selected constellation.")
      }
      if (character.initial_astral_core_id === coreId) {
        throw new Error("The character's initial class is already unlocked.")
      }

      const existingUnlocks = await db.character_unlocked_cores.where({ character_id: characterId }).toArray()
      if (existingUnlocks.some((entry) => entry.astral_core_id === coreId)) {
        throw new Error("This class is already unlocked.")
      }

      const cost = calculateCatalogItemPrice({
        tier: 5,
        catalogId,
        characterAlignmentCatalogId: character.alignment_catalog_id,
        characterAlignmentPosition: character.alignment_position,
        catalogs,
        category: "class",
        modifiers,
      })
      if (cost === null || !Number.isInteger(cost) || cost < 0) {
        throw new Error("The class price could not be calculated.")
      }
      const currentCg = Number(stats.cg ?? 0)
      if (currentCg < cost) throw new Error(`Not enough CG. Unlocking this class costs ${cost} CG.`)

      const existingProgress = await db.character_constellation_progress
        .where("[character_id+catalog_id]")
        .equals([characterId, catalogId])
        .first()
      const cgInvested = Number(existingProgress?.cg_invested ?? 0) + cost
      const updatedStats: LocalContent<CharacterSecondaryStats> = markDirty({
        ...stats,
        cg: currentCg - cost,
      })
      const updatedProgress: LocalContent<CharacterConstellationProgress> = markDirty({
        id: existingProgress?.id ?? crypto.randomUUID(),
        character_id: characterId,
        catalog_id: catalogId,
        cg_invested: cgInvested,
      })
      const unlocked: LocalContent<CharacterUnlockedCore> = markDirty({
        id: crypto.randomUUID(),
        character_id: characterId,
        astral_core_id: coreId,
        catalog_id: catalogId,
        cg_cost: cost,
      })

      await db.character_secondary_stats.put(updatedStats)
      await db.character_constellation_progress.put(updatedProgress)
      await db.character_unlocked_cores.put(unlocked)

      const rewardModuleIds = [...new Set(core.unlock_rewards_config?.unlock_module_ids ?? [])]
      const ownedModules = await db.character_modules.where({ character_id: characterId }).toArray()
      const ownedModuleKeys = new Set(ownedModules.map((entry) => moduleCatalogKey(
        getCharacterModuleCatalogId(entry) ?? "",
        entry.module_id,
      )))
      const rewardModules = rewardModuleIds
        .filter((id) => !ownedModuleKeys.has(moduleCatalogKey(catalogId, id)))
        .map((moduleId) => markDirty({
          id: crypto.randomUUID(),
          character_id: characterId,
          module_id: moduleId,
          source: "catalog" as const,
          source_id: catalogId,
          catalog_id: catalogId,
          purchase_cost: 0,
          is_purchase: false,
        }))
      if (rewardModules.length) await db.character_modules.bulkPut(rewardModules)

      let perkGranted = false
      const rewardPerkId = core.unlock_rewards_config?.unlock_perk_id
      if (rewardPerkId) {
        const ownedPerks = await db.character_perks.where({ character_id: characterId }).toArray()
        if (!ownedPerks.some((entry) => entry.perk_id === rewardPerkId)) {
          const rewardPerk: LocalContent<CharacterPerk> = markDirty({
            id: crypto.randomUUID(),
            character_id: characterId,
            perk_id: rewardPerkId,
            catalog_id: catalogId,
            astral_core_id: coreId,
            level_cost: 0,
          })
          await db.character_perks.put(rewardPerk)
          perkGranted = true
        }
      }

      return {
        cost,
        cgRemaining: updatedStats.cg,
        cgInvested,
        level: Math.floor(cgInvested / 3),
        modulesGranted: rewardModules.length,
        perkGranted,
      }
    },
  )
}

/** Toggles a perk or restriction. Removing one releases its committed levels; total levels never decrease. */
export async function purchaseCharacterPerk(input: {
  characterId: string
  perkId: string
  coreId: string
  catalogId: string
}): Promise<CharacterLaboratoryPerkPurchaseResult> {
  const { characterId, perkId, coreId, catalogId } = input

  return db.transaction(
    "rw",
    db.characters,
    db.character_perks,
    db.character_unlocked_cores,
    db.character_constellation_progress,
    db.perks,
    db.astral_cores,
    db.catalogs,
    db.stat_modifiers,
    db.sync_queue,
    async () => {
      const [character, perk, core, progress, catalog] = await Promise.all([
        db.characters.get(characterId),
        db.perks.get(perkId),
        db.astral_cores.get(coreId),
        db.character_constellation_progress.where("[character_id+catalog_id]")
          .equals([characterId, catalogId]).first(),
        db.catalogs.get(catalogId),
      ])
      if (!character || !perk || !core) {
        throw new Error("Character, perk, or class data is unavailable. Reopen the class and try again.")
      }
      if (core.catalog_id !== catalogId || perk.astral_core_id !== coreId) {
        throw new Error("This perk or restriction does not belong to the selected class.")
      }

      const ownedPerks = await db.character_perks.where({ character_id: characterId }).toArray()
      const existing = ownedPerks.find((entry) => entry.perk_id === perkId)
      const [perksRows, coreRows, statModifiers] = await Promise.all([
        db.perks.toArray(),
        db.astral_cores.toArray(),
        db.stat_modifiers.where({ character_id: characterId }).toArray(),
      ])
      const perks = perksRows as Perk[]
      const cores = coreRows as AstralCore[]
      const levelsUsed = calculateCatalogLevelsUsed({
        catalogId,
        characterPerks: ownedPerks,
        perks,
        cores,
        statModifiers: statModifiers as StatModifier[],
        statTree: catalog?.stat_tree,
      })
      const totalLevels = Math.floor(Number(progress?.cg_invested ?? 0) / 3)

      // Clicking an earned perk again removes it and releases its level cost.
      if (existing) {
        const levelCost = Math.max(0, Number(existing.level_cost ?? perk.tier) || 0)
        await db.character_perks.delete(existing.id)
        await db.sync_queue.add({
          id: crypto.randomUUID(),
          table: "character_perks",
          entity_id: existing.id,
          action: "delete",
          created_at: new Date().toISOString(),
        })
        return {
          earned: false,
          levelsUsed: Math.max(0, levelsUsed - levelCost),
          totalLevels,
          levelCost,
        }
      }

      if (perk.perk_type !== "Restricción") {
        const unlockedCores = await db.character_unlocked_cores.where({ character_id: characterId }).toArray()
        const classUnlocked = character.initial_astral_core_id === coreId ||
          unlockedCores.some((entry) => entry.astral_core_id === coreId)
        if (!classUnlocked) throw new Error("Unlock this class before earning one of its perks.")
      }

      const levelCost = Math.max(0, Number(perk.tier) || 0)
      if (levelsUsed + levelCost > totalLevels) {
        throw new Error(`Not enough levels. This tier requires ${levelCost}; ${Math.max(0, totalLevels - levelsUsed)} remain (${levelsUsed}/${totalLevels} used).`)
      }

      const acquired: LocalContent<CharacterPerk> = markDirty({
        id: crypto.randomUUID(),
        character_id: characterId,
        perk_id: perkId,
        catalog_id: catalogId,
        astral_core_id: coreId,
        level_cost: levelCost,
      })
      await db.character_perks.put(acquired)

      return {
        earned: true,
        levelsUsed: levelsUsed + levelCost,
        totalLevels,
        levelCost,
      }
    },
  )
}

export async function fetchCharacterConstellationProgress(
  characterId: string,
): Promise<CharacterConstellationProgress[]> {
  return db.character_constellation_progress.where({ character_id: characterId }).toArray()
}

export async function fetchCharacterUnlockedCores(
  characterId: string,
): Promise<CharacterUnlockedCore[]> {
  return db.character_unlocked_cores.where({ character_id: characterId }).toArray()
}

export async function fetchCharacterLaboratorySnapshot(
  characterId: string,
): Promise<CharacterLaboratorySnapshot> {
  const [secondaryStats, modules, perks, unlockedCores, statModifiers] = await Promise.all([
    db.character_secondary_stats.get(characterId),
    db.character_modules.where({ character_id: characterId }).toArray(),
    db.character_perks.where({ character_id: characterId }).toArray(),
    db.character_unlocked_cores.where({ character_id: characterId }).toArray(),
    db.stat_modifiers.where({ character_id: characterId }).toArray(),
  ])
  return { secondaryStats, modules, perks, unlockedCores, statModifiers }
}
