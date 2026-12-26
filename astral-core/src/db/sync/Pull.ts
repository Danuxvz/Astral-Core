import { db } from "../Dexie"
import { supabase } from "../Supabase"

export async function pullCharacterData(userId: string, lastSync: string) {
  await pullUserGroups(userId, lastSync)
  await pullUserCharacters(userId, lastSync)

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
  for (const tableName of directTables) await pullTableByKey(tableName, "character_id", characterIds, lastSync)

  const allSkills = await db.character_skills.where("character_id").anyOf(characterIds).toArray()
  const skillIds = allSkills.map((skill) => skill.id)
  if (skillIds.length > 0) {
    await pullTableByKey("character_skill_modules", "character_skill_id", skillIds, lastSync)
    await pullTableByKey("character_skill_restrictions", "character_skill_id", skillIds, lastSync)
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

  for (const row of data ?? []) {
    const local = await db.character_groups.get(row.id)
    const pendingDelete = await db.sync_queue
      .where("[table+entity_id+action]")
      .equals(["character_groups", row.id, "delete"])
      .first()
    if (pendingDelete || local?.sync_status === "pending" || local?.sync_status === "error") continue
    await db.character_groups.put({ ...row, sync_status: "synced" })
  }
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

  for (const row of data ?? []) {
    const local = await db.characters.get(row.id)
    if (local?.sync_status === "pending" || local?.sync_status === "error") continue
    const { content_type, character_notes, ...characterRow } = row
    await db.characters.put({
      ...characterRow,
      contentType: content_type ?? "character",
      characterNotes: character_notes ?? undefined,
      sync_status: "synced",
    })
  }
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

  const table = (db as any)[tableName]
  if (!table) return
  for (const row of data ?? []) {
    const localKey = row.id ?? row[keyColumn]
    const pendingDelete = await db.sync_queue
      .where("[table+entity_id+action]")
      .equals([tableName, localKey, "delete"])
      .first()
    if (pendingDelete) continue

    const local = await table.get(localKey)
    if (local?.sync_status === "pending" || local?.sync_status === "error") continue
    await table.put({ ...row, sync_status: "synced" })
  }
}

export async function pullGlobalTable(tableName: string, lastSync?: string) {
  let query = supabase.from(tableName).select("*")
  if (lastSync) query = query.gt("updated_at", lastSync)
  const { data, error } = await query
  if (error) {
    console.error("Global pull error:", tableName, error)
    return
  }

  const table = (db as any)[tableName]
  if (!table) return
  for (const row of data ?? []) {
    const local = await table.get(row.id)
    if (local?.sync_status === "pending" || local?.sync_status === "error") continue
    await table.put({ ...row, sync_status: "synced" })
  }
}
