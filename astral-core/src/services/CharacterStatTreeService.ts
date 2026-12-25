import { db } from "../db/Dexie"
import type {
  AstralCore,
  Catalog,
  LocalContent,
  StatModifier,
  StatTreeNode,
  StatTreePurchaseResult,
  PrimaryStatTreeStat,
} from "../types/Types"
import { markDirty } from "../manager/syncHelper"
import { statTreeRootId, getReachableStatTreeNodeIds, areOwnedStatNodesConnected, PRIMARY_STAT_TREE_STATS } from "../types/Types"

export function getPurchasedStatTreeNodeIds(modifiers: StatModifier[]): Set<string> {
  return new Set(
    modifiers
      .filter((modifier) => modifier.source_type === "stat_tree")
      .map((modifier) => modifier.source_id),
  )
}

/**
 * Root rewards are free permanent stat modifiers. The stable source ID makes
 * reconciliation idempotent and lets later Studio edits update the reward.
 */
function rootRewardSourceId(coreId: string, stat: string, occurrence: number): string {
  return `root:${coreId}:${stat}:${occurrence}`
}

export async function ensureCharacterStatTreeRootRewards(characterId: string): Promise<void> {
  await db.transaction(
    "rw",
    db.characters,
    db.character_unlocked_cores,
    db.catalogs,
    db.astral_cores,
    db.stat_modifiers,
    db.sync_queue,
    async () => {
      const [character, unlockedRows, catalogs, cores, existingModifiers] = await Promise.all([
        db.characters.get(characterId),
        db.character_unlocked_cores.where({ character_id: characterId }).toArray(),
        db.catalogs.toArray(),
        db.astral_cores.toArray(),
        db.stat_modifiers.where({ character_id: characterId }).toArray(),
      ])
      if (!character) return

      const catalogById = new Map(catalogs.map((catalog) => [catalog.id, catalog as Catalog]))
      const coreById = new Map(cores.map((core) => [core.id, core as AstralCore]))
      const unlockedCoreIds = new Set<string>([
        ...(character.initial_astral_core_id ? [character.initial_astral_core_id] : []),
        ...unlockedRows.map((entry) => entry.astral_core_id),
      ])
      const expected = new Map<string, { stat: StatModifier["stat"]; value: number; catalog_id: string }>()

      for (const coreId of unlockedCoreIds) {
        const core = coreById.get(coreId)
        const catalogId = core?.catalog_id
        if (!catalogId) continue
        const root = catalogById.get(catalogId)?.stat_tree?.roots?.find((item) => item.core_id === coreId)
        if (!root) continue
        const occurrences = new Map<string, number>()
        for (const reward of root.rewards ?? []) {
          const occurrence = occurrences.get(reward.stat) ?? 0
          occurrences.set(reward.stat, occurrence + 1)
          expected.set(rootRewardSourceId(coreId, reward.stat, occurrence), {
            stat: reward.stat,
            value: Number(reward.value),
            catalog_id: catalogId,
          })
        }
      }

      const existingRoots = existingModifiers.filter((modifier) => modifier.source_type === "stat_tree_root")
      const existingBySource = new Map(existingRoots.map((modifier) => [modifier.source_id, modifier]))

      for (const modifier of existingRoots) {
        if (expected.has(modifier.source_id)) continue
        await db.stat_modifiers.delete(modifier.id)
        await db.sync_queue.add({
          id: crypto.randomUUID(),
          table: "stat_modifiers",
          entity_id: modifier.id,
          action: "delete",
          created_at: new Date().toISOString(),
        })
      }

      for (const [sourceId, reward] of expected) {
        const current = existingBySource.get(sourceId)
        if (current) {
          if (current.stat !== reward.stat || Number(current.value) !== reward.value || current.type !== "flat" || current.catalog_id !== reward.catalog_id) {
            await db.stat_modifiers.put(markDirty({ ...current, stat: reward.stat, value: reward.value, catalog_id: reward.catalog_id, type: "flat" }))
          }
          continue
        }
        const row: LocalContent<StatModifier> = markDirty({
          id: crypto.randomUUID(),
          character_id: characterId,
          source_type: "stat_tree_root",
          source_id: sourceId,
          catalog_id: reward.catalog_id,
          stat: reward.stat,
          value: reward.value,
          type: "flat",
        })
        await db.stat_modifiers.add(row)
      }
    },
  )
}

function isNodeConnectedToUnlockedProgress(input: {
  node: StatTreeNode
  catalog: Catalog
  ownedNodeIds: Set<string>
  unlockedCoreIds: Set<string>
}): boolean {
  const { node, catalog, ownedNodeIds, unlockedCoreIds } = input
  const graph = catalog.stat_tree
  if (!graph) return false
  return (graph.connections ?? []).some((edge) => {
    const neighborId = edge.from_id === node.id
      ? edge.to_id
      : edge.to_id === node.id
        ? edge.from_id
        : null
    if (!neighborId) return false
    if (neighborId.startsWith("core:")) {
      return unlockedCoreIds.has(neighborId.slice("core:".length))
    }
    return ownedNodeIds.has(neighborId)
  })
}

/** Purchases a star for one constellation level if it touches the unlocked graph. */
export async function purchaseCharacterStatTreeNode(input: {
  characterId: string
  catalogId: string
  nodeId: string
  selectedStat?: PrimaryStatTreeStat
}): Promise<StatTreePurchaseResult> {
  const { characterId, catalogId, nodeId, selectedStat } = input
  return db.transaction(
    "rw",
    db.characters,
    db.character_constellation_progress,
    db.character_unlocked_cores,
    db.character_perks,
    db.perks,
    db.astral_cores,
    db.catalogs,
    db.stat_modifiers,
    db.sync_queue,
    async () => {
      const [character, catalog, progress, unlockedRows, statModifiers, characterPerks, perks, cores] = await Promise.all([
        db.characters.get(characterId),
        db.catalogs.get(catalogId),
        db.character_constellation_progress.where("[character_id+catalog_id]").equals([characterId, catalogId]).first(),
        db.character_unlocked_cores.where({ character_id: characterId }).toArray(),
        db.stat_modifiers.where({ character_id: characterId }).toArray(),
        db.character_perks.where({ character_id: characterId }).toArray(),
        db.perks.toArray(),
        db.astral_cores.toArray(),
      ])
      if (!character || !catalog) throw new Error("Character or constellation data is unavailable.")
      const node = catalog.stat_tree?.nodes?.find((entry) => entry.id === nodeId)
      if (!node) throw new Error("This stat star is no longer part of the selected constellation.")

      const unlockedCoreIds = new Set<string>([
        ...(character.initial_astral_core_id ? [character.initial_astral_core_id] : []),
        ...unlockedRows.map((entry) => entry.astral_core_id),
      ])
      const existing = statModifiers.find((modifier) =>
        modifier.source_type === "stat_tree" && modifier.source_id === nodeId &&
        (modifier.catalog_id === catalogId || !modifier.catalog_id),
      )

      let effectiveStat: StatModifier["stat"]
      if (existing) {
        effectiveStat = existing.stat
      } else if (node.stat === "stat") {
        if (!selectedStat || !(PRIMARY_STAT_TREE_STATS as readonly string[]).includes(selectedStat)) {
          throw new Error("Choose one of MIG, DEX, WLP, INT, or STL for this STAT upgrade.")
        }
        effectiveStat = selectedStat
      } else {
        effectiveStat = node.stat
      }

      const nodesInCatalog = new Set((catalog.stat_tree?.nodes ?? []).map((entry) => entry.id))
      const perksById = new Map(perks.map((perk) => [perk.id, perk]))
      const coresById = new Map((cores as AstralCore[]).map((core) => [core.id, core]))
      const levelsFromPerks = (characterPerks as any[]).reduce((sum, owned) => {
        const perk = perksById.get(owned.perk_id)
        const coreId = owned.astral_core_id ?? perk?.astral_core_id ?? null
        const core = coreId ? coresById.get(coreId) : undefined
        const belongs = owned.catalog_id ? owned.catalog_id === catalogId : core?.catalog_id === catalogId
        return belongs ? sum + Math.max(0, Number(owned.level_cost ?? perk?.tier ?? 0) || 0) : sum
      }, 0)
      const levelsFromNodes = statModifiers.filter((modifier) =>
        modifier.source_type === "stat_tree" &&
        (modifier.catalog_id === catalogId || nodesInCatalog.has(modifier.source_id)),
      ).length
      const levelsUsed = levelsFromPerks + levelsFromNodes
      const totalLevels = Math.floor(Number(progress?.cg_invested ?? 0) / 3)

      // Clicking an owned star deselects it and releases its one committed level.
      if (existing) {
        const remainingOwned = statModifiers
          .filter((modifier) => modifier.source_type === "stat_tree" &&
            (modifier.catalog_id === catalogId || nodesInCatalog.has(modifier.source_id)) &&
            modifier.id !== existing.id)
          .map((modifier) => modifier.source_id)
        if (!areOwnedStatNodesConnected(catalog.stat_tree, unlockedCoreIds, remainingOwned)) {
          throw new Error("Remove the connected stat upgrades first. This star is still a path to another purchased upgrade.")
        }
        await db.stat_modifiers.delete(existing.id)
        await db.sync_queue.add({
          id: crypto.randomUUID(),
          table: "stat_modifiers",
          entity_id: existing.id,
          action: "delete",
          created_at: new Date().toISOString(),
        })
        return {
          node,
          effectiveStat,
          owned: false,
          levelsUsed: Math.max(0, levelsUsed - 1),
          totalLevels,
          levelCost: 1,
        }
      }

      const ownedNodeIds = new Set(getPurchasedStatTreeNodeIds(statModifiers))
      const reachableNodeIds = getReachableStatTreeNodeIds(
        catalog.stat_tree,
        unlockedCoreIds,
        ownedNodeIds,
      )
      if (!reachableNodeIds.has(nodeId)) {
        throw new Error("Unlock a connected stat first to reach this star.")
      }
      if (levelsUsed + 1 > totalLevels) {
        throw new Error(`Not enough levels. This star requires 1 level; ${Math.max(0, totalLevels - levelsUsed)} remain (${levelsUsed}/${totalLevels} used).`)
      }

      const modifier: LocalContent<StatModifier> = markDirty({
        id: crypto.randomUUID(),
        character_id: characterId,
        source_type: "stat_tree",
        source_id: node.id,
        catalog_id: catalogId,
        stat: effectiveStat,
        value: Number(node.value),
        type: "flat",
      })
      await db.stat_modifiers.add(modifier)
      return { node, effectiveStat, owned: true, levelsUsed: levelsUsed + 1, totalLevels, levelCost: 1 }
    },
  )
}

export function getUnlockedCoreRootIds(coreIds: string[]): Set<string> {
  return new Set(coreIds.map((coreId) => statTreeRootId(coreId)))
}
