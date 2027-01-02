import { db } from "../Dexie"
import { supabase } from "../Supabase"
import type { Table } from "dexie"
import type { LocalContent } from "../../types/Types"
import { fetchPerksByIds, isUuid } from "../../services/PerkService"
import { fetchModulesByIds } from "../../services/ModuleService"

const DIRECT_CHARACTER_TABLES = [
  "character_stats", "character_secondary_stats", "character_skills", "character_modules",
  "character_constellation_progress", "character_unlocked_cores", "character_items", "character_perks",
  "character_jobs", "character_archetypes", "stat_modifiers", "character_perk_modules",
] as const
const SKILL_SCOPED_TABLES = ["character_skill_modules", "character_skill_restrictions"] as const

export async function pushCharacterData(userId: string) {
  const [pendingGroups, characters] = await Promise.all([
    db.character_groups.where({ user_id: userId }).and((row) => row.sync_status === "pending" || row.sync_status === "error").toArray(),
    db.characters.where({ user_id: userId }).toArray(),
  ])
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
  const readyCharacterIds = new Set(characters.filter((character) => character.sync_status === "synced").map((character) => character.id))
  const pendingChars = characters.filter((row) => row.sync_status === "pending" || row.sync_status === "error")
  for (const character of pendingChars) {
    try {
      const { sync_status, updated_at, contentType, characterNotes, ...clean } = character
      const { error } = await supabase.from("characters").upsert({ ...clean, content_type: contentType ?? "character", character_notes: characterNotes ?? null })
      if (error) throw error
      await db.characters.update(character.id, { sync_status: "synced" })
      readyCharacterIds.add(character.id)
    } catch (err) {
      console.error("Push failed (characters):", character.id, err)
      await db.characters.update(character.id, { sync_status: "error" })
    }
  }

  const characterIds = [...readyCharacterIds]
  if (characterIds.length > 0) {
    const pendingByTable = await Promise.all(DIRECT_CHARACTER_TABLES.map(async (tableName) => {
      const table = (db as any)[tableName] as Table<LocalContent<any>>
      const pendingRows = await table.where("character_id").anyOf(characterIds)
        .and((row) => row.sync_status === "pending" || row.sync_status === "error").toArray()
      return { tableName, table, pendingRows }
    }))
    for (const { tableName, table, pendingRows } of pendingByTable) await pushRows(tableName, table, pendingRows)

    const allSkills = await db.character_skills.where("character_id").anyOf(characterIds).toArray()
    const skillIds = allSkills.map((skill) => skill.id)
    if (skillIds.length > 0) {
      const pendingBySkillTable = await Promise.all(SKILL_SCOPED_TABLES.map(async (tableName) => {
        const table = (db as any)[tableName] as Table<LocalContent<any>>
        const pendingRows = await table.where("character_skill_id").anyOf(skillIds)
          .and((row) => row.sync_status === "pending" || row.sync_status === "error").toArray()
        return { tableName, table, pendingRows }
      }))
      for (const { tableName, table, pendingRows } of pendingBySkillTable) await pushRows(tableName, table, pendingRows)
    }
  }
  await processSyncQueue()
}

async function ensureModuleDefinitionExists(moduleId: string): Promise<void> {
  if (!moduleId) throw new Error("A character module has no module_id.")
  const { data: remote, error: lookupError } = await supabase.from("modules").select("id").eq("id", moduleId).maybeSingle()
  if (lookupError) throw lookupError
  if (remote) return
  let localModule = await db.modules.get(moduleId)
  if (!localModule) localModule = (await fetchModulesByIds([moduleId])).find((module) => module.id === moduleId) as any
  if (!localModule) throw new Error(`The referenced module (${moduleId}) does not exist in the local cache or Supabase modules table. Check the Astral Core reward configuration.`)
  const { sync_status, updated_at, contentType, ...cleanModule } = localModule as any
  const { error: insertError } = await supabase.from("modules").upsert({ ...cleanModule, content_type: contentType ?? "module", updated_at: updated_at ?? new Date().toISOString() })
  if (insertError) throw insertError
}

async function ensurePerkDefinitionExists(perkId: string): Promise<void> {
  if (!perkId) throw new Error("A character perk has no perk_id.")
  const { data: remote, error: lookupError } = await supabase.from("perks").select("id").eq("id", perkId).maybeSingle()
  if (lookupError) throw lookupError
  if (remote) return
  let localPerk = await db.perks.get(perkId)
  if (!localPerk) localPerk = (await fetchPerksByIds([perkId])).find((perk) => perk.id === perkId) as any
  if (!localPerk) throw new Error(`The referenced perk (${perkId}) does not exist in the local cache or Supabase perks table. Check the Astral Core unlock_perk_id configuration.`)
  const { sync_status, updated_at, contentType, ...cleanPerk } = localPerk as any
  const { error: insertError } = await supabase.from("perks").upsert({ ...cleanPerk, content_type: contentType ?? "perk", updated_at: updated_at ?? new Date().toISOString() })
  if (insertError) throw insertError
}

async function pushRows(tableName: string, table: Table<LocalContent<any>>, rows: any[]) {
  for (const record of rows) {
    try {
      if (tableName === "character_modules") await ensureModuleDefinitionExists(record.module_id)
      if (tableName === "character_perks") {
        if (!isUuid(String(record.perk_id ?? ""))) {
          console.warn("Keeping legacy non-UUID character perk locally; it cannot be synced:", record.perk_id)
          await table.update(record.id, { sync_status: "synced" })
          continue
        }
        await ensurePerkDefinitionExists(record.perk_id)
      }
      if (tableName === "character_perk_modules") {
        const parentPerk = await db.character_perks.get(record.character_perk_id)
        if (!parentPerk || !isUuid(String(parentPerk.perk_id ?? ""))) {
          console.warn("Keeping legacy character-perk module slots locally; their parent perk cannot sync:", record.character_perk_id)
          await table.update(record.id, { sync_status: "synced" })
          continue
        }
        if (parentPerk.sync_status !== "synced") throw new Error("The owning character perk has not synced yet; its module slots will be retried after the perk exists remotely.")
      }
      const { sync_status, updated_at, ...cleanRecord } = record
      let result
      if (tableName === "character_skill_modules") {
        result = await supabase.from(tableName).upsert(cleanRecord, { onConflict: "character_skill_id,position" })
      } else if (tableName === "stat_modifiers" && record.source_type === "stat_progression" && record.identity_key) {
        // Logical identity is unique across devices; the incoming row UUID may
        // differ, but the same node purchase always updates the same remote row.
        result = await supabase.from(tableName).upsert(cleanRecord, { onConflict: "identity_key" })
      } else {
        result = await supabase.from(tableName).upsert(cleanRecord)
      }
      if (result.error) throw result.error
      const localKey = record.id ?? record.character_id
      await table.update(localKey, { sync_status: "synced" })
    } catch (err) {
      console.error("Push failed:", tableName, record.id ?? record.character_id, err)
      const localKey = record.id ?? record.character_id
      await table.update(localKey, { sync_status: "error" })
    }
  }
}

async function processSyncQueue() {
  const queueItems = (await db.sync_queue.toArray()).sort((a, b) => a.created_at.localeCompare(b.created_at))
  const failures: string[] = []
  for (const item of queueItems) {
    try {
      if (item.action === "delete") {
        const keyColumn = item.key_column ?? "id"
        const { data: deletedRows, error: deleteError } = await supabase.from(item.table).delete().eq(keyColumn, item.entity_id).select(keyColumn)
        if (deleteError) throw deleteError
        if (!deletedRows?.length) {
          const { data: remainingRows, error: checkError } = await supabase.from(item.table).select(keyColumn).eq(keyColumn, item.entity_id).limit(1)
          if (checkError) throw checkError
          if (remainingRows?.length) throw new Error(`Delete was not applied to ${item.table}.${keyColumn}=${item.entity_id}; check row permissions and foreign-key dependencies.`)
        }
      }
      await db.sync_queue.delete(item.id)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      console.error("Sync queue processing failed:", item, err)
      failures.push(`${item.table}: ${message}`)
    }
  }
  if (failures.length) throw new Error(`Some local deletions are still waiting to sync. ${failures.slice(0, 3).join("; ")}`)
}
