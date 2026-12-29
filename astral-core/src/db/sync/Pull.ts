import { db } from "../Dexie"
import { supabase } from "../Supabase"

/**
 * Pull the roster first, then fetch the character-owned tables in parallel.
 * The old implementation awaited every table one by one and opened up to three
 * IndexedDB operations per row. That made a first sync pay the sum of all
 * Supabase round-trips plus a long sequence of tiny writes.
 */
export async function pullCharacterData(userId: string, lastSync: string) {
  await Promise.all([
    pullUserGroups(userId, lastSync),
    pullUserCharacters(userId, lastSync),
  ])

  const characters = await db.characters.where({ user_id: userId }).toArray()
  const characterIds = characters.map((character) => character.id)
  if (characterIds.length === 0) return

  const directTables = [
    "character_stats",
    "character_secondary_stats",
    "character_skills",
    "character_modules",
    "character_constellation_progress",
    "character_unlocked_cores",
    "character_items",
    "character_perks",
    "character_jobs",
    "character_archetypes",
    "stat_modifiers",
    "character_perk_modules",
  ]

  // These tables are all scoped directly to a character and have no dependency
  // on one another during a pull, so they can be requested concurrently.
  await Promise.all(directTables.map((tableName) =>
    pullTableByKey(tableName, "character_id", characterIds, lastSync),
  ))

  const allSkills = await db.character_skills.where("character_id").anyOf(characterIds).toArray()
  const skillIds = allSkills.map((skill) => skill.id)
  if (skillIds.length > 0) {
    await Promise.all([
      pullTableByKey("character_skill_modules", "character_skill_id", skillIds, lastSync),
      pullTableByKey("character_skill_restrictions", "character_skill_id", skillIds, lastSync),
    ])
  }
}

async function pullUserGroups(userId: string, lastSync: string) {
  const { data, error } = await supabase
    .from("character_groups")
    .select("*")
    .eq("user_id", userId)
    .gt("updated_at", lastSync)
  if (error) {
    console.error("Pull character groups error:", error)
    return
  }

  await mergeRemoteRows("character_groups", "id", data ?? [], (row) => ({
    ...row,
    sync_status: "synced",
  }))
}

async function pullUserCharacters(userId: string, lastSync: string) {
  const { data, error } = await supabase
    .from("characters")
    .select("*")
    .eq("user_id", userId)
    .gt("updated_at", lastSync)
  if (error) {
    console.error("Pull characters error:", error)
    return
  }

  await mergeRemoteRows("characters", "id", data ?? [], (row) => {
    const { content_type, character_notes, ...characterRow } = row
    return {
      ...characterRow,
      contentType: content_type ?? "character",
      characterNotes: character_notes ?? undefined,
      sync_status: "synced",
    }
  })
}

/**
 * Merge one remote result set with the local cache in a single Dexie write
 * transaction. Pending local edits and queued deletes always win over remote
 * data, exactly as in the row-by-row implementation.
 */
async function mergeRemoteRows(
  tableName: string,
  keyColumn: string,
  rows: any[],
  mapRow: (row: any) => any = (row) => ({ ...row, sync_status: "synced" }),
) {
  if (rows.length === 0) return
  const table = (db as any)[tableName]
  if (!table) return

  const keys = rows.map((row) => row.id ?? row[keyColumn])
  await db.transaction("rw", table, db.sync_queue, async () => {
    const [localRows, queuedDeletes] = await Promise.all([
      table.bulkGet(keys),
      db.sync_queue.where("table").equals(tableName).and((entry) => entry.action === "delete").toArray(),
    ])
    const deletedIds = new Set(queuedDeletes.map((entry) => entry.entity_id))
    const accepted = rows.filter((row, index) => {
      const localKey = keys[index]
      if (deletedIds.has(localKey)) return false
      const local = localRows[index]
      return local?.sync_status !== "pending" && local?.sync_status !== "error"
    }).map(mapRow)

    if (accepted.length > 0) await table.bulkPut(accepted)
  })
}

async function pullTableByKey(tableName: string, keyColumn: string, ids: string[], lastSync: string) {
  if (ids.length === 0) return
  const { data, error } = await supabase
    .from(tableName)
    .select("*")
    .in(keyColumn, ids)
    .gt("updated_at", lastSync)
  if (error) {
    console.error(`Pull error (${tableName}):`, error)
    return
  }

  await mergeRemoteRows(tableName, keyColumn, data ?? [])
}

export async function pullGlobalTable(tableName: string, lastSync?: string) {
  let query = supabase.from(tableName).select("*")
  if (lastSync) query = query.gt("updated_at", lastSync)
  const { data, error } = await query
  if (error) {
    console.error("Global pull error:", tableName, error)
    return
  }

  await mergeRemoteRows(tableName, "id", data ?? [])
}
