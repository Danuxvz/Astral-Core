import { db } from "../Dexie"
import { supabase } from "../Supabase"

type RemoteTombstone = {
  table_name: string
  entity_id: string
  key_column: string
  deleted_at: string
}

/**
 * Pull the roster first, then fetch character-owned tables in parallel.
 * Remote deletion tombstones are applied before changed rows so a deleted row
 * cannot be reintroduced by a stale/overlapping delta response.
 */
export async function pullCharacterData(userId: string, lastSync: string) {
  await pullRemoteTombstones(userId, lastSync)

  const rosterResults = await Promise.all([
    pullUserGroups(userId, lastSync),
    pullUserCharacters(userId, lastSync),
  ])
  if (rosterResults.some((result) => !result)) {
    throw new Error("A character roster pull failed; the sync cursor was not advanced.")
  }

  const characters = await db.characters.where({ user_id: userId }).toArray()
  const characterIds = characters.map((character) => character.id)
  if (characterIds.length === 0) return

  const directTables = [
    "character_stats", "character_secondary_stats", "character_skills",
    "character_modules", "character_constellation_progress", "character_unlocked_cores",
    "character_items", "character_perks", "character_jobs", "character_archetypes",
    "stat_modifiers", "character_perk_modules",
  ]

  const directResults = await Promise.all(directTables.map((tableName) =>
    pullTableByKey(tableName, "character_id", characterIds, lastSync),
  ))
  if (directResults.some((result) => !result)) {
    throw new Error("A character data pull failed; the sync cursor was not advanced.")
  }

  const allSkills = await db.character_skills.where("character_id").anyOf(characterIds).toArray()
  const skillIds = allSkills.map((skill) => skill.id)
  if (skillIds.length > 0) {
    const skillResults = await Promise.all([
      pullTableByKey("character_skill_modules", "character_skill_id", skillIds, lastSync),
      pullTableByKey("character_skill_restrictions", "character_skill_id", skillIds, lastSync),
    ])
    if (skillResults.some((result) => !result)) {
      throw new Error("A character skill relation pull failed; the sync cursor was not advanced.")
    }
  }
}

/**
 * Tombstones are written by PostgreSQL DELETE triggers, so deletes performed
 * from another device (or directly in Supabase) are visible to every client.
 * Page the feed because a busy account can exceed PostgREST's row limit.
 */
async function pullRemoteTombstones(userId: string, lastSync: string): Promise<void> {
  const pageSize = 500
  let offset = 0
  while (true) {
    const { data, error } = await supabase
      .from("sync_tombstones")
      .select("table_name,entity_id,key_column,deleted_at")
      .eq("user_id", userId)
      .gt("deleted_at", lastSync)
      .order("deleted_at", { ascending: true })
      .range(offset, offset + pageSize - 1)

    if (error) throw new Error(`Could not retrieve remote deletion tombstones: ${error.message}`)
    const tombstones = (data ?? []) as RemoteTombstone[]
    if (tombstones.length === 0) break

    for (const tombstone of tombstones) {
      await applyRemoteTombstone(tombstone)
    }
    if (tombstones.length < pageSize) break
    offset += pageSize
  }
}

/** Only tables in this allow-list can be targeted by a remote tombstone. */
const TOMBSTONE_TABLES: Record<string, string> = {
  characters: "id",
  character_groups: "id",
  character_stats: "character_id",
  character_secondary_stats: "character_id",
  character_skills: "id",
  character_skill_modules: "id",
  character_skill_restrictions: "id",
  character_perk_modules: "id",
  character_modules: "id",
  character_constellation_progress: "id",
  character_unlocked_cores: "id",
  character_items: "id",
  character_jobs: "id",
  character_perks: "id",
  character_archetypes: "id",
  stat_modifiers: "id",
}

async function applyRemoteTombstone(tombstone: RemoteTombstone): Promise<void> {
  const expectedKey = TOMBSTONE_TABLES[tombstone.table_name]
  if (!expectedKey || expectedKey !== tombstone.key_column) {
    console.warn("Ignoring an unsupported remote deletion tombstone", tombstone)
    return
  }

  const table = (db as any)[tombstone.table_name]
  if (!table) return

  // A local pending edit wins a concurrent delete. This avoids silently losing
  // unsynced work; the next push can recreate the row on the server.
  const local = await table.get(tombstone.entity_id)
  if (local?.sync_status === "pending" || local?.sync_status === "error") return

  await table.delete(tombstone.entity_id)

  // Dexie does not enforce the remote FK cascade. Mirror the important local
  // cascades so deleted parents do not leave orphaned skill rows in the UI.
  if (tombstone.table_name === "characters") {
    const characterId = tombstone.entity_id
    await db.transaction("rw", [
      db.character_stats, db.character_secondary_stats, db.character_skills,
      db.character_skill_modules, db.character_skill_restrictions, db.character_perk_modules,
      db.character_modules, db.character_constellation_progress, db.character_unlocked_cores,
      db.character_items, db.character_jobs, db.character_perks, db.character_archetypes,
      db.stat_modifiers, db.character_inventory_ui_states,
    ], async () => {
      const skills = await db.character_skills.where({ character_id: characterId }).toArray()
      const skillIds = skills.map((skill) => skill.id)
      if (skillIds.length) {
        await db.character_skill_modules.where("character_skill_id").anyOf(skillIds).delete()
        await db.character_skill_restrictions.where("character_skill_id").anyOf(skillIds).delete()
      }
      await Promise.all([
        db.character_stats.delete(characterId),
        db.character_secondary_stats.delete(characterId),
        db.character_skills.where({ character_id: characterId }).delete(),
        db.character_perk_modules.where({ character_id: characterId }).delete(),
        db.character_modules.where({ character_id: characterId }).delete(),
        db.character_constellation_progress.where({ character_id: characterId }).delete(),
        db.character_unlocked_cores.where({ character_id: characterId }).delete(),
        db.character_items.where({ character_id: characterId }).delete(),
        db.character_jobs.where({ character_id: characterId }).delete(),
        db.character_perks.where({ character_id: characterId }).delete(),
        db.character_archetypes.where({ character_id: characterId }).delete(),
        db.stat_modifiers.where({ character_id: characterId }).delete(),
        db.character_inventory_ui_states.where({ character_id: characterId }).delete(),
      ])
    })
  } else if (tombstone.table_name === "character_skills") {
    await Promise.all([
      db.character_skill_modules.where({ character_skill_id: tombstone.entity_id }).delete(),
      db.character_skill_restrictions.where({ character_skill_id: tombstone.entity_id }).delete(),
    ])
  }
}

async function pullUserGroups(userId: string, lastSync: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("character_groups").select("*").eq("user_id", userId).gt("updated_at", lastSync)
  if (error) { console.error("Pull character groups error:", error); return false }
  await mergeRemoteRows("character_groups", "id", data ?? [], (row) => ({ ...row, sync_status: "synced" }))
  return true
}

async function pullUserCharacters(userId: string, lastSync: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("characters").select("*").eq("user_id", userId).gt("updated_at", lastSync)
  if (error) { console.error("Pull characters error:", error); return false }
  await mergeRemoteRows("characters", "id", data ?? [], (row) => {
    const { content_type, character_notes, ...characterRow } = row
    return { ...characterRow, contentType: content_type ?? "character", characterNotes: character_notes ?? undefined, sync_status: "synced" }
  })
  return true
}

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
    const accepted = rows.filter((_, index) => {
      const localKey = keys[index]
      if (deletedIds.has(localKey)) return false
      const local = localRows[index]
      return local?.sync_status !== "pending" && local?.sync_status !== "error"
    }).map(mapRow)
    if (accepted.length > 0) await table.bulkPut(accepted)
  })
}

async function pullTableByKey(tableName: string, keyColumn: string, ids: string[], lastSync: string): Promise<boolean> {
  if (ids.length === 0) return true
  const { data, error } = await supabase
    .from(tableName).select("*").in(keyColumn, ids).gt("updated_at", lastSync)
  if (error) { console.error(`Pull error (${tableName}):`, error); return false }
  await mergeRemoteRows(tableName, keyColumn, data ?? [])
  return true
}

export async function pullGlobalTable(tableName: string, lastSync?: string) {
  let query = supabase.from(tableName).select("*")
  if (lastSync) query = query.gt("updated_at", lastSync)
  const { data, error } = await query
  if (error) { console.error("Global pull error:", tableName, error); throw error }
  await mergeRemoteRows(tableName, "id", data ?? [])
}
