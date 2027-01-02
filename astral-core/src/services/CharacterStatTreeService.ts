import { db } from "../db/Dexie"
import { supabase } from "../db/Supabase"
import type {
  AstralCore,
  Catalog,
  LocalContent,
  StatModifier,
  StatTreePurchaseResult,
  PrimaryStatTreeStat,
} from "../types/Types"
import { markDirty } from "../manager/syncHelper"
import { reconcileCharacterResourceMaxima } from "../manager/ResourceMaxima"
import {
  statTreeRootId,
  getReachableStatTreeNodeIds,
  areOwnedStatNodesConnected,
  PRIMARY_STAT_TREE_STATS,
} from "../types/Types"

const STAT_PROGRESSION_SOURCE = "stat_progression" as const

function progressionIdentity(characterId: string, catalogId: string | null, nodeId: string): string {
  return `${STAT_PROGRESSION_SOURCE}:${characterId}:${catalogId ?? "legacy"}:${nodeId}`
}

// Deterministic UUID keeps the local Dexie primary key identical on every
// device, while identity_key provides the matching database-level constraint.
function stableProgressionId(identity: string): string {
  const seeds = [2166136261, 2246822519, 3266489917, 668265263]
  const hashes = seeds.map((seed, index) => {
    let hash = seed >>> 0
    for (let i = 0; i < identity.length; i++) {
      hash = Math.imul(hash ^ identity.charCodeAt(i), index % 2 ? 3266489917 : 16777619)
      hash ^= hash >>> (13 + index)
    }
    return (hash >>> 0).toString(16).padStart(8, "0")
  })
  const hex = hashes.join("").split("")
  hex[12] = "5"
  hex[16] = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16)
  const value = hex.join("")
  return `${value.slice(0, 8)}-${value.slice(8, 12)}-${value.slice(12, 16)}-${value.slice(16, 20)}-${value.slice(20)}`
}

function queueModifierDelete(modifier: StatModifier): Promise<string> {
  return db.sync_queue.add({
    id: crypto.randomUUID(),
    table: "stat_modifiers",
    entity_id: modifier.id,
    action: "delete",
    created_at: new Date().toISOString(),
  })
}

async function removeProgressionRows(rows: StatModifier[]): Promise<void> {
  for (const row of rows) {
    await db.stat_modifiers.delete(row.id)
    await queueModifierDelete(row)
  }
}

/**
 * Refresh only this character's purchased stat-tree rows. A full character pull
 * before every click caused unnecessary network work and slowed the Laboratory.
 * Pending local edits are retained; synced local rows missing remotely are
 * discarded because the server is authoritative for the cross-device toggle.
 */
async function refreshRemoteProgressionRows(characterId: string, catalogId: string, nodeId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from("stat_modifiers")
    .select("*")
    .eq("character_id", characterId)
    .eq("source_type", STAT_PROGRESSION_SOURCE)

  if (error) {
    // Keep the normal local-first behavior while offline. The stable row ID
    // and database uniqueness constraints still prevent duplicate purchases.
    console.warn("Could not refresh remote stat progressions before toggling; using local state.", error)
    return []
  }

  const remoteRows = (data ?? []) as Array<StatModifier & { updated_at?: string | null }>
  const queuedDeletes = await db.sync_queue
    .where("table").equals("stat_modifiers")
    .and((entry) => entry.action === "delete")
    .toArray()
  const queuedDeleteIds = new Set(queuedDeletes.map((entry) => entry.entity_id))
  // A just-deselected node may still exist remotely until its queued DELETE is
  // pushed. Do not resurrect it from the remote snapshot on the next click.
  const pendingDeleteIdsForNode = remoteRows
    .filter((row) => queuedDeleteIds.has(row.id)
      && row.source_id === nodeId
      && (row.catalog_id === catalogId || !row.catalog_id))
    .map((row) => row.id)
  await db.transaction("rw", [db.stat_modifiers, db.sync_queue], async () => {
    const localRows = await db.stat_modifiers.where({ character_id: characterId }).toArray()
    const remoteIds = new Set(remoteRows.map((row) => row.id))
    const localRowsToRemove = localRows.filter((row) =>
      row.source_type === STAT_PROGRESSION_SOURCE &&
      row.sync_status !== "pending" && row.sync_status !== "error" &&
      !remoteIds.has(row.id),
    )
    if (localRowsToRemove.length) await db.stat_modifiers.bulkDelete(localRowsToRemove.map((row) => row.id))

    const locallyPendingIds = new Set(localRows
      .filter((row) => row.source_type === STAT_PROGRESSION_SOURCE && (row.sync_status === "pending" || row.sync_status === "error"))
      .map((row) => row.id))
    const acceptedRemoteRows = remoteRows
      .filter((row) => !locallyPendingIds.has(row.id) && !queuedDeleteIds.has(row.id))
      .map((row) => ({
        ...row,
        updated_at: row.updated_at ?? new Date().toISOString(),
        sync_status: "synced" as const,
      }))
    if (acceptedRemoteRows.length) await db.stat_modifiers.bulkPut(acceptedRemoteRows)
  })
  return pendingDeleteIdsForNode
}

async function reconcileResourcesInTransaction(characterId: string): Promise<void> {
  const [stats, secondary, modifiers] = await Promise.all([
    db.character_stats.get(characterId),
    db.character_secondary_stats.get(characterId),
    db.stat_modifiers.where({ character_id: characterId }).toArray(),
  ])
  if (!stats || !secondary) return
  const result = reconcileCharacterResourceMaxima(stats, secondary, modifiers)
  if (result.changed) await db.character_secondary_stats.put(markDirty({ ...secondary, ...result.patch }))
}

export function getPurchasedStatTreeNodeIds(modifiers: StatModifier[]): Set<string> {
  return new Set(modifiers
    .filter((modifier) => modifier.source_type === STAT_PROGRESSION_SOURCE)
    .map((modifier) => modifier.source_id))
}

function rootRewardSourceId(coreId: string, stat: string, occurrence: number): string {
  return `root:${coreId}:${stat}:${occurrence}`
}

export async function ensureCharacterStatTreeRootRewards(characterId: string): Promise<void> {
  await db.transaction(
    "rw",
    [db.characters, db.character_unlocked_cores, db.catalogs, db.astral_cores, db.stat_modifiers, db.character_stats, db.character_secondary_stats, db.sync_queue],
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
            stat: reward.stat, value: Number(reward.value), catalog_id: catalogId,
          })
        }
      }

      const existingRoots = existingModifiers.filter((modifier) => modifier.source_type === "stat_tree_root")
      const existingBySource = new Map(existingRoots.map((modifier) => [modifier.source_id, modifier]))
      for (const modifier of existingRoots) {
        if (expected.has(modifier.source_id)) continue
        await db.stat_modifiers.delete(modifier.id)
        await queueModifierDelete(modifier)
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
          id: crypto.randomUUID(), character_id: characterId, source_type: "stat_tree_root",
          source_id: sourceId, catalog_id: reward.catalog_id, stat: reward.stat, value: reward.value, type: "flat",
        })
        await db.stat_modifiers.add(row)
      }
      await reconcileResourcesInTransaction(characterId)
    },
  )
}

/** Purchases or removes one logical stat progression, regardless of device-generated row IDs. */
export async function purchaseCharacterStatTreeNode(input: {
  characterId: string
  catalogId: string
  nodeId: string
  selectedStat?: PrimaryStatTreeStat
}): Promise<StatTreePurchaseResult> {
  const { characterId, catalogId, nodeId, selectedStat } = input
  // Refresh this narrow relation only; do not force a full character pull for
  // every stat click. Offline edits continue from the last local snapshot.
  const pendingDeleteIdsForNode = await refreshRemoteProgressionRows(characterId, catalogId, nodeId)
  return db.transaction(
    "rw",
    [db.characters, db.character_constellation_progress, db.character_unlocked_cores, db.catalogs, db.stat_modifiers, db.character_stats, db.character_secondary_stats, db.sync_queue],
    async () => {
      const [character, catalog, progress, unlockedRows, statModifiers] = await Promise.all([
        db.characters.get(characterId),
        db.catalogs.get(catalogId),
        db.character_constellation_progress.where("[character_id+catalog_id]").equals([characterId, catalogId]).first(),
        db.character_unlocked_cores.where({ character_id: characterId }).toArray(),
        db.stat_modifiers.where({ character_id: characterId }).toArray(),
      ])
      if (!character || !catalog) throw new Error("Character or constellation data is unavailable.")
      const node = catalog.stat_tree?.nodes?.find((entry) => entry.id === nodeId)
      if (!node) throw new Error("This stat star is no longer part of the selected constellation.")

      const unlockedCoreIds = new Set<string>([
        ...(character.initial_astral_core_id ? [character.initial_astral_core_id] : []),
        ...unlockedRows.map((entry) => entry.astral_core_id),
      ])
      // Collapse any old random-ID duplicates before computing allowance or
      // connectivity. Prefer the exact constellation row, then the newest row.
      const nodesInCatalog = new Set((catalog.stat_tree?.nodes ?? []).map((entry) => entry.id))
      const candidateRows = statModifiers.filter((modifier) =>
        modifier.source_type === STAT_PROGRESSION_SOURCE &&
        (modifier.catalog_id === catalogId || (!modifier.catalog_id && nodesInCatalog.has(modifier.source_id)))
      )
      const preferredByNode = new Map<string, StatModifier>()
      for (const row of candidateRows) {
        const current = preferredByNode.get(row.source_id)
        const rowExact = row.catalog_id === catalogId
        const currentExact = current?.catalog_id === catalogId
        if (!current || (rowExact && !currentExact) || (rowExact === currentExact && String((row as any).updated_at ?? "") > String((current as any).updated_at ?? ""))) {
          preferredByNode.set(row.source_id, row)
        }
      }
      const duplicateRows = candidateRows.filter((row) => preferredByNode.get(row.source_id)?.id !== row.id)
      if (duplicateRows.length) await removeProgressionRows(duplicateRows)
      const normalizedModifiers = statModifiers.filter((row) => !duplicateRows.some((duplicate) => duplicate.id === row.id))

      const nodeRows = normalizedModifiers.filter((modifier) =>
        modifier.source_type === STAT_PROGRESSION_SOURCE && modifier.source_id === nodeId &&
        (modifier.catalog_id === catalogId || !modifier.catalog_id),
      )
      const existing = [...nodeRows].sort((a, b) => {
        const aExact = a.catalog_id === catalogId ? 1 : 0
        const bExact = b.catalog_id === catalogId ? 1 : 0
        return bExact - aExact || String((b as any).updated_at ?? "").localeCompare(String((a as any).updated_at ?? ""))
      })[0]

      let effectiveStat: StatModifier["stat"]
      if (existing) effectiveStat = existing.stat
      else if (node.stat === "stat") {
        if (!selectedStat || !(PRIMARY_STAT_TREE_STATS as readonly string[]).includes(selectedStat)) {
          throw new Error("Choose one of MIG, DEX, WLP, INT, or STL for this STAT upgrade.")
        }
        effectiveStat = selectedStat
      } else effectiveStat = node.stat

      const allOwnedRows = normalizedModifiers.filter((modifier) =>
        modifier.source_type === STAT_PROGRESSION_SOURCE &&
        (modifier.catalog_id === catalogId || (!modifier.catalog_id && nodesInCatalog.has(modifier.source_id))),
      )
      const ownedByNode = new Map<string, StatModifier>()
      for (const row of allOwnedRows) {
        const current = ownedByNode.get(row.source_id)
        if (!current || (row.catalog_id === catalogId && current.catalog_id !== catalogId)) ownedByNode.set(row.source_id, row)
      }
      const progressionsUsed = ownedByNode.size
      const statProgressionLimit = Math.floor(Number(progress?.cg_invested ?? 0) / 3)

      if (existing) {
        const remainingOwned = [...ownedByNode.keys()].filter((id) => id !== nodeId)
        if (!areOwnedStatNodesConnected(catalog.stat_tree, unlockedCoreIds, remainingOwned)) {
          throw new Error("Remove the connected stat upgrades first. This star is still a path to another purchased upgrade.")
        }
        // Remove every matching copy, including legacy rows with a null catalog_id.
        await removeProgressionRows(nodeRows)
        await reconcileResourcesInTransaction(characterId)
        return {
          node, effectiveStat, owned: false,
          levelsUsed: Math.max(0, progressionsUsed - 1), totalLevels: statProgressionLimit, levelCost: 0,
        }
      }

      const ownedNodeIds = new Set(ownedByNode.keys())
      const reachableNodeIds = getReachableStatTreeNodeIds(catalog.stat_tree, unlockedCoreIds, ownedNodeIds)
      if (!reachableNodeIds.has(nodeId)) throw new Error("Unlock a connected stat first to reach this star.")
      if (progressionsUsed + 1 > statProgressionLimit) {
        throw new Error(`You have used all ${statProgressionLimit} stat progressions available in this constellation. Invest more CG to gain another progression slot.`)
      }

      // If this node was deselected moments ago, its remote row can still be
      // awaiting deletion. Cancel that tombstone before re-purchasing; otherwise
      // the queued DELETE could erase the replacement after it is pushed.
      if (pendingDeleteIdsForNode.length) {
        const obsoleteDeletes = await db.sync_queue
          .where("table").equals("stat_modifiers")
          .and((entry) => entry.action === "delete" && pendingDeleteIdsForNode.includes(entry.entity_id))
          .toArray()
        if (obsoleteDeletes.length) await db.sync_queue.bulkDelete(obsoleteDeletes.map((entry) => entry.id))
      }

      // Reconcile a legacy null-catalog row into the canonical identity rather
      // than creating a second copy of the same node.
      const legacyRows = nodeRows.filter((row) => !row.catalog_id)
      if (legacyRows.length > 0) {
        const keep = legacyRows[0]
        await db.stat_modifiers.put(markDirty({
          ...keep, catalog_id: catalogId, identity_key: progressionIdentity(characterId, catalogId, nodeId),
        }))
        await removeProgressionRows([...legacyRows.slice(1), ...nodeRows.filter((row) => row.id !== keep.id && row.catalog_id === catalogId)])
      } else {
        const modifier: LocalContent<StatModifier> = markDirty({
          id: stableProgressionId(progressionIdentity(characterId, catalogId, nodeId)), character_id: characterId, source_type: STAT_PROGRESSION_SOURCE,
          source_id: node.id, catalog_id: catalogId,
          identity_key: progressionIdentity(characterId, catalogId, nodeId),
          stat: effectiveStat, value: Number(node.value), type: "flat",
        })
        await db.stat_modifiers.add(modifier)
      }
      await reconcileResourcesInTransaction(characterId)
      return {
        node, effectiveStat, owned: true,
        levelsUsed: progressionsUsed + 1, totalLevels: statProgressionLimit, levelCost: 0,
      }
    },
  )
}

export function getUnlockedCoreRootIds(coreIds: string[]): Set<string> {
  return new Set(coreIds.map((coreId) => statTreeRootId(coreId)))
}
