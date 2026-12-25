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
  "character_items",
  "character_jobs",
  "character_perks",
  "character_archetypes",
  "stat_modifiers"
] as const

/** Tables that belong to a character_skill (have a `character_skill_id` column) */
const SKILL_SCOPED_TABLES = [
  "character_skill_modules",
  "character_skill_restrictions"
] as const

export async function pushCharacterData(userId: string) {
  // Groups must exist remotely before characters can reference group_id.
  const pendingGroups = await db.character_groups
    .where({ user_id: userId })
    .and(row => row.sync_status === "pending" || row.sync_status === "error")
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

  // 1. All characters of this user
  const characters = await db.characters.where({ user_id: userId }).toArray()
  const characterIds = characters.map(c => c.id)

  // 2. Push pending character rows first. All related character tables reference these rows.
  const pendingChars = await db.characters
    .where({ user_id: userId })
    .and(row => {
      const status = (row as any).sync_status
      return status === "pending" || status === "error"
    })
    .toArray()

  for (const char of pendingChars) {
    try {
      const { sync_status, updated_at, contentType, characterNotes, ...clean } = char
      const { error } = await supabase.from("characters").upsert({
        ...clean,
        content_type: contentType ?? "character",
        character_notes: characterNotes ?? null,
      })
      if (error) throw error
      await db.characters.update(char.id, { sync_status: "synced" })
    } catch (err) {
      console.error("Push failed (characters):", char.id, err)
      await db.characters.update(char.id, { sync_status: "error" })
    }
  }

  // 3. Push direct character tables
  for (const tableName of DIRECT_CHARACTER_TABLES) {
    const table = (db as any)[tableName] as Table<LocalContent<any>>
    const pendingRows = await table
      .where("character_id")
      .anyOf(characterIds)
      .and(row => {
        const status = (row as any).sync_status
        return status === "pending" || status === "error"
      })
      .toArray()

    await pushRows(tableName, table, pendingRows)
  }

  // 4. Push skill-scoped tables (need to get skill IDs first)
  if (characterIds.length > 0) {
    const allSkills = await db.character_skills
      .where("character_id")
      .anyOf(characterIds)
      .toArray()
    const skillIds = allSkills.map(s => s.id)

    for (const tableName of SKILL_SCOPED_TABLES) {
      const table = (db as any)[tableName] as Table<LocalContent<any>>
      const pendingRows = await table
        .where("character_skill_id")
        .anyOf(skillIds)
        .and(row => {
          const status = (row as any).sync_status
          return status === "pending" || status === "error"
        })
        .toArray()

      await pushRows(tableName, table, pendingRows)
    }
  }

  // 5. Process sync_queue
  await processSyncQueue()
}

/** Helper: push an array of pending rows to Supabase */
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
  const queueItems = await db.sync_queue.toArray()
  for (const item of queueItems) {
    try {
      if (item.action === "delete") {
        const { error } = await supabase.from(item.table).delete().eq("id", item.entity_id)
        if (error) throw error
      }
      await db.sync_queue.delete(item.id)
    } catch (err) {
      console.error("Sync queue processing failed:", item, err)
    }
  }
}
