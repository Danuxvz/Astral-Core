import { useEffect, useMemo } from "react"
import { useCharacterStore } from "../../../manager/CharacterStore"
import { db } from "../../../db/Dexie"
import { runSync } from "../../../db/sync/SyncManager"
import { fetchItemsByIds } from "../../../services/ItemService"
import { reconcileCharacterResourceMaxima } from "../../../manager/ResourceMaxima"

/** Mirrors each equipped equipment copy's catalog bonuses into the existing stat_modifiers table. */
export default function CharacterEquipmentModifierSync() {
  const data = useCharacterStore((state) => state.data)
  const addStatModifier = useCharacterStore((state) => state.addStatModifier)
  const removeStatModifier = useCharacterStore((state) => state.removeStatModifier)
  const updateSecondaryStats = useCharacterStore((state) => state.updateSecondaryStats)
  const characterId = data?.character.id ?? null
  const ownerId = data?.character.user_id ?? data?.character.created_by ?? null
  const equippedRows = data?.items ?? []
  const inventoryKey = useMemo(() => equippedRows
    .filter((row) => row.equipped && Number(row.quantity) > 0)
    .map((row) => `${row.id}:${row.item_id}`)
    .sort()
    .join("|"), [equippedRows])

  // The first local character snapshot can arrive before later equipment or
  // stat-tree modifiers are reconciled. Keep full resources full as the
  // effective maximum grows, without restoring HP/EP already spent.
  useEffect(() => {
    if (!data?.stats || !data.secondaryStats) return
    const result = reconcileCharacterResourceMaxima(data.stats, data.secondaryStats, data.statModifiers)
    if (result.changed) {
      void updateSecondaryStats(result.patch).catch((error) => {
        console.error("Could not reconcile character HP/EP with effective stat maxima", error)
      })
    }
  }, [characterId, data?.stats, data?.secondaryStats, data?.statModifiers, updateSecondaryStats])

  useEffect(() => {
    if (!characterId) return
    let active = true
    const reconcile = async () => {
      const equipped = equippedRows.filter((row) => row.equipped && Number(row.quantity) > 0)
      const itemIds = [...new Set(equipped.map((row) => row.item_id))]
      let definitions
      try { definitions = itemIds.length ? await fetchItemsByIds(itemIds) : [] }
      catch (error) { console.error("Could not resolve equipped equipment stat bonuses", error); return }
      if (!active) return

      const definitionById = new Map(definitions.map((item) => [item.id, item]))
      const desired = new Map<string, { sourceId: string; stat: string; value: number }>()
      for (const row of equipped) {
        const item = definitionById.get(row.item_id)
        if (!item || item.item_type !== "equipment") continue
        for (const modifier of item.stat_modifiers_data ?? []) {
          if (!Number.isFinite(Number(modifier.value)) || Number(modifier.value) === 0) continue
          const key = `${row.id}:${modifier.stat}`
          desired.set(key, { sourceId: row.id, stat: modifier.stat, value: Number(modifier.value) })
        }
      }

      const existing = useCharacterStore.getState().data?.statModifiers ?? []
      const existingItemModifiers = existing.filter((modifier) => modifier.source_type === "item")
      const existingByKey = new Map(existingItemModifiers.map((modifier) => [`${modifier.source_id}:${modifier.stat}`, modifier]))

      let changed = false
      for (const [key, modifier] of existingByKey) {
        const wanted = desired.get(key)
        if (!wanted || Number((modifier as any).value) !== wanted.value) {
          await removeStatModifier(modifier.id)
          await db.sync_queue.add({
            id: crypto.randomUUID(),
            table: "stat_modifiers",
            entity_id: modifier.id,
            action: "delete",
            created_at: new Date().toISOString(),
          })
          changed = true
        }
      }
      for (const [key, modifier] of desired) {
        const current = existingByKey.get(key)
        if (!current || Number((current as any).value) !== modifier.value) {
          await addStatModifier({
            character_id: characterId,
            source_type: "item",
            source_id: modifier.sourceId,
            stat: modifier.stat as any,
            value: modifier.value,
            type: "flat",
          })
          changed = true
        }
      }
      if (changed && ownerId) {
        void runSync(ownerId).catch((error) => console.warn("Equipment stat modifiers will sync later", error))
      }
    }
    void reconcile()
    return () => { active = false }
    // The item definitions are fetched only when the equipped inventory changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [characterId, ownerId, inventoryKey, addStatModifier, removeStatModifier])

  return null
}
