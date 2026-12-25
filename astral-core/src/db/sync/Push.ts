import { db } from "../Dexie"
import { supabase } from "../Supabase"
import type { Table } from "dexie"
import type { LocalContent } from "../../types/Types"

/** Tables that belong directly to a character (have a `character_id` column) */
const DIRECT_CHARACTER_TABLES = [
  "character_stats",
  "character_secondary_stats",
  "character_skills",
  "character_modules",
  "character_constellation_progress",
  "character_unlocked_cores",
  "character_items",
  "character_jobs",
  "character_perks",
  "character_archetypes",
  "stat_modifiers",
] as const

const SKILL_SCOPED_TABLES = ["character_skill_modules", "character_skill_restrictions"] as const

export async function pushCharacterData(userId: string) {
  const pendingGroups = await db.character_groups
    .where({ user_id: userId })
    .and((row) => row.sync_status === "pending" || row.sync_status === "error")
    .toArray()

  for (const group of pendingGroups) {
    try {
      const { sync_status, updated_at, ...clean } = group
      const { error } = await supabase.from("character_groups").upsert(clean)
      if (error) throw error
      await db.character_groups.update(group.id, { sync_status: "synced" })
    } catch (err) {
      console.error("Push failed (character_groups):", group.id, err)
      await db.character_groups.update(group.id, { sync_status: "error" })
    }
  }

  const characters = await db.characters.where({ user_id: userId }).toArray()
  const characterIds = characters.map((character) => character.id)
  const pendingChars = await db.characters
    .where({ user_id: userId })
    .and((row) => row.sync_status === "pending" || row.sync_status === "error")
    .toArray()

  for (const character of pendingChars) {
    try {
      const { sync_status, updated_at, contentType, characterNotes, ...clean } = character
      const { error } = await supabase.from("characters").upsert({
        ...clean,
        content_type: contentType ?? "character",
        character_notes: characterNotes ?? null,
      })
      if (error) throw error
      await db.characters.update(character.id, { sync_status: "synced" })
    } catch (err) {
      console.error("Push failed (characters):", character.id, err)
      await db.characters.update(character.id, { sync_status: "error" })
    }
  }

  for (const tableName of DIRECT_CHARACTER_TABLES) {
    const table = (db as any)[tableName] as Table<LocalContent<any>>
    const pendingRows = await table
      .where("character_id")
      .anyOf(characterIds)
      .and((row) => row.sync_status === "pending" || row.sync_status === "error")
      .toArray()
    await pushRows(tableName, table, pendingRows)
  }

  if (characterIds.length > 0) {
    const allSkills = await db.character_skills.where("character_id").anyOf(characterIds).toArray()
    const skillIds = allSkills.map((skill) => skill.id)
    for (const tableName of SKILL_SCOPED_TABLES) {
      const table = (db as any)[tableName] as Table<LocalContent<any>>
      const pendingRows = await table
        .where("character_skill_id")
        .anyOf(skillIds)
        .and((row) => row.sync_status === "pending" || row.sync_status === "error")
        .toArray()
      await pushRows(tableName, table, pendingRows)
    }
  }

  await processSyncQueue()
}

async function pushRows(tableName: string, table: Table<LocalContent<any>>, rows: any[]) {
  for (const record of rows) {
    try {
      const { sync_status, updated_at, ...cleanRecord } = record
      const { error } = await supabase.from(tableName).upsert(cleanRecord)
      if (error) throw error
      const localKey = record.id ?? record.character_id
      await table.update(localKey, { sync_status: "synced" })
    } catch (err) {
      console.error("Push failed:", tableName, record.id, err)
      const localKey = record.id ?? record.character_id
      await table.update(localKey, { sync_status: "error" })
    }
  }
}

async function processSyncQueue() {
  const queueItems = (await db.sync_queue.toArray()).sort((a, b) => a.created_at.localeCompare(b.created_at))
  for (const item of queueItems) {
    try {
      if (item.action === "delete") {
        const { error } = await supabase.from(item.table).delete().eq(item.key_column ?? "id", item.entity_id)
        if (error) throw error
      }
      await db.sync_queue.delete(item.id)
    } catch (err) {
      console.error("Sync queue processing failed:", item, err)
    }
  }
}
