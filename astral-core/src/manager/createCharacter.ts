import { db } from "../db/Dexie"
import type {
  Character,
  CharacterStats,
  CharacterSecondaryStats,
  LocalContent,
  Perk,
} from "../types/Types"
import {
  ensureInitialAstralCoreRewardDefinitions,
  getInitialAstralCoreFields,
} from "./initialAstralCore"
import { markDirty } from "./syncHelper"
import { MAX_DISADVANTAGE_POINTS, MAX_ORIGIN_POINTS, getAvailableOriginPoints, getDisadvantagePoints } from "./originRules"
import { ensureCharacterStatTreeRootRewards } from "../services/CharacterStatTreeService"
import { fetchPerksByIds } from "../services/PerkService"
import { fetchAstralCoresByIds } from "../services/AstralCoreService"

export interface NewCharacterInput {
  name: string
  initialAstralCoreId: string
  originPerkIds?: string[]
  disadvantagePerkIds?: string[]
}

/** Creates a character, records its optional Origen choices, and grants starting-core rewards. */
export async function createCharacterRecord(
  userId: string,
  input: NewCharacterInput,
): Promise<string> {
  const id = crypto.randomUUID()
  const name = input.name.trim()

  if (!name) throw new Error("A character name is required.")
  if (!input.initialAstralCoreId) throw new Error("Choose an initial Astral Core before creating the character.")

  const { initial_astral_core_id, alignment_catalog_id, alignment_position, assignment } =
    await getInitialAstralCoreFields(input.initialAstralCoreId)
  const resolvedAssignment = await ensureInitialAstralCoreRewardDefinitions(assignment)

  const originPerkIds = [...new Set(input.originPerkIds ?? [])]
  const disadvantagePerkIds = [...new Set(input.disadvantagePerkIds ?? [])]
  if (originPerkIds.some((id) => disadvantagePerkIds.includes(id))) {
    throw new Error("A perk cannot be selected as both an Origen and a Desventaja.")
  }
  const selectedOriginIds = [...originPerkIds, ...disadvantagePerkIds]
  const selectedOriginPerks = selectedOriginIds.length ? await fetchPerksByIds(selectedOriginIds) : []
  const selectedPerksById = new Map(selectedOriginPerks.map((perk) => [perk.id, perk]))
  if (selectedOriginIds.some((id) => !selectedPerksById.has(id))) {
    throw new Error("One or more selected Origen perks could not be found. Reopen the selector and try again.")
  }
  const referencedCores = await fetchAstralCoresByIds(selectedOriginPerks.map((perk) => perk.astral_core_id ?? ""))
  const coreNameById = new Map(referencedCores.map((core) => [core.id, core.name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase()]))
  const isDisadvantage = (perk: Perk) => coreNameById.get(perk.astral_core_id ?? "") === "desventaja"
  const isOrigin = (perk: Perk) => coreNameById.get(perk.astral_core_id ?? "") === "origen"
  const selectedDisadvantages = disadvantagePerkIds.map((id) => selectedPerksById.get(id)!)
  const selectedOrigins = originPerkIds.map((id) => selectedPerksById.get(id)!)
  if (selectedDisadvantages.some((perk) => perk.perk_type !== "Perk" || !isDisadvantage(perk)) || selectedOrigins.some((perk) => perk.perk_type !== "Perk" || !isOrigin(perk))) {
    throw new Error("The selected perks no longer match the Origen and Desventaja categories.")
  }
  const disadvantagePoints = getDisadvantagePoints(selectedDisadvantages.map((perk) => perk.tier))
  if (disadvantagePoints > MAX_DISADVANTAGE_POINTS) {
    throw new Error("Desventajas can grant at most 4 Origen points in total.")
  }
  const availableOriginPoints = getAvailableOriginPoints(selectedDisadvantages.map((perk) => perk.tier))
  const spentOriginPoints = selectedOrigins.reduce((sum, perk) => sum + Math.max(0, Number(perk.tier) || 0), 0)
  if (spentOriginPoints > availableOriginPoints || spentOriginPoints > MAX_ORIGIN_POINTS) {
    throw new Error("The selected Orígenes cost more points than are available. The maximum Origen budget is 5 points.")
  }

  const character: LocalContent<Character> = markDirty({
    id,
    created_by: userId,
    name,
    description: "",
    contentType: "character",
    user_id: userId,
    alignments: ["neutral"],
    status: "hidden",
    group_id: null,
    // PostgreSQL roster_order is bigint because this stores a millisecond timestamp.
    roster_order: Date.now(),
    initial_astral_core_id,
    alignment_catalog_id,
    alignment_position,
  })

  const stats: LocalContent<CharacterStats> = markDirty({
    character_id: id,
    mig_dice: 8, mig_temp: 0,
    dex_dice: 8, dex_temp: 0,
    wlp_dice: 8, wlp_temp: 0,
    int_dice: 8, int_temp: 0,
    stl_dice: 8, stl_temp: 0,
  })

  const secondaryStats: LocalContent<CharacterSecondaryStats> = markDirty({
    character_id: id,
    hp: 24, hp_temp: 0, current_hp: 24,
    ep: 8, ep_temp: 0, current_ep: 8,
    df: 8, df_temp: 0,
    dm: 8, dm_temp: 0,
    impr: 1, impr_temp: 0,
    mov: 8, mov_temp: 0,
    atk: 0, atk_temp: 0,
    dmg: 0, dmg_temp: 0,
    equip: 2, equip_temp: 0,
    jobs_temp: 0,
    cg: 0,
    sp: 0,
  })

  const rewardModuleIds = [...new Set([
    ...resolvedAssignment.creationModuleIds,
    ...resolvedAssignment.unlockModuleIds,
  ])]
  const rewardModules = rewardModuleIds.map((moduleId) => markDirty({
    id: crypto.randomUUID(),
    character_id: id,
    module_id: moduleId,
    source: "catalog" as const,
    source_id: resolvedAssignment.catalog.id,
    catalog_id: resolvedAssignment.catalog.id,
    purchase_cost: 0,
    is_purchase: false,
  }))

  const originPerkRows: LocalContent<import("../types/Types").CharacterPerk>[] = [
    ...selectedOrigins.map((perk) => markDirty({
      id: crypto.randomUUID(), character_id: id, perk_id: perk.id,
      catalog_id: null, astral_core_id: perk.astral_core_id ?? null, level_cost: Math.max(0, Number(perk.tier) || 0),
    })),
    ...selectedDisadvantages.map((perk) => markDirty({
      id: crypto.randomUUID(), character_id: id, perk_id: perk.id,
      catalog_id: null, astral_core_id: perk.astral_core_id ?? null, level_cost: 0,
    })),
  ]

  const rewardPerks: LocalContent<import("../types/Types").CharacterPerk>[] = resolvedAssignment.unlockPerkId
    ? [markDirty({
        id: crypto.randomUUID(),
        character_id: id,
        perk_id: resolvedAssignment.unlockPerkId,
        catalog_id: resolvedAssignment.catalog.id,
        astral_core_id: resolvedAssignment.core.id,
        // Unlock rewards are granted automatically and cost no levels.
        level_cost: 0,
      })]
    : []

  await db.transaction(
    "rw",
    [db.characters, db.character_stats, db.character_secondary_stats, db.character_modules, db.character_perks],
    async () => {
      await db.characters.add(character)
      await db.character_stats.add(stats)
      await db.character_secondary_stats.add(secondaryStats)
      if (rewardModules.length) await db.character_modules.bulkAdd(rewardModules)
      if (rewardPerks.length || originPerkRows.length) await db.character_perks.bulkAdd([...rewardPerks, ...originPerkRows])
    },
  )

  await ensureCharacterStatTreeRootRewards(id)
  return id
}
