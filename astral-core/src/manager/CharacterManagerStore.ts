import { create } from "zustand"
import { db } from "../db/Dexie"
import type { Character, CharacterGroup, CharacterManagerState, LocalContent } from "../types/Types"
import { markDirty } from "./syncHelper"

const sortCharacters = (characters: LocalContent<Character>[]) =>
  [...characters].sort((a, b) =>
    (a.roster_order ?? 0) - (b.roster_order ?? 0) || a.name.localeCompare(b.name),
  )

export const useCharacterManagerStore = create<CharacterManagerState>((set, get) => ({
  characters: [],
  groups: [],
  selectedCharacterId: null,
  activeGroupId: "all",
  isLoading: false,
  error: null,

  loadCharacters: async (userId) => {
    set({ isLoading: true, error: null })
    try {
      const [characters, groups] = await Promise.all([
        db.characters.where({ user_id: userId }).toArray(),
        db.character_groups.where({ user_id: userId }).toArray(),
      ])
      const sortedCharacters = sortCharacters(characters.filter((character) => character.character_kind !== "npc"))
      const sortedGroups = groups.sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name))
      const currentId = get().selectedCharacterId
      const selectedCharacterId = sortedCharacters.some((character) => character.id === currentId)
        ? currentId
        : sortedCharacters[0]?.id ?? null
      const activeGroupId = get().activeGroupId
      const groupStillExists = activeGroupId === "all" || sortedGroups.some((group) => group.id === activeGroupId)
      set({
        characters: sortedCharacters,
        groups: sortedGroups,
        selectedCharacterId,
        activeGroupId: groupStillExists ? activeGroupId : "all",
        isLoading: false,
      })
    } catch (error) {
      console.error("Failed to load character list", error)
      set({ error: "Unable to load characters.", isLoading: false })
    }
  },

  selectCharacter: (selectedCharacterId) => set({ selectedCharacterId }),
  setActiveGroup: (activeGroupId) => set({ activeGroupId }),

  createGroup: async (userId, rawName) => {
    const name = rawName.trim()
    if (!name) throw new Error("A group name is required.")
    const existing = get().groups.find((group) => group.name.toLocaleLowerCase() === name.toLocaleLowerCase())
    if (existing) {
      set({ activeGroupId: existing.id })
      return existing.id
    }
    const id = crypto.randomUUID()
    const sort_order = get().groups.reduce((maximum, group) => Math.max(maximum, group.sort_order), -1) + 1
    const group: LocalContent<CharacterGroup> = markDirty({
      id,
      user_id: userId,
      name,
      sort_order,
      created_at: new Date().toISOString(),
    })
    await db.character_groups.put(group)
    set({ groups: [...get().groups, group], activeGroupId: id })
    return id
  },

  deleteGroup: async (groupId) => {
    const state = get()
    const group = state.groups.find((entry) => entry.id === groupId)
    if (!group) return
    const existingUngrouped = sortCharacters(state.characters.filter((character) => !character.group_id))
    const members = sortCharacters(state.characters.filter((character) => character.group_id === groupId))
    const characterUpdates = members.map((character, index) => markDirty({
      ...character,
      group_id: null,
      roster_order: existingUngrouped.length + index,
    }))
    await db.transaction("rw", db.characters, db.character_groups, db.sync_queue, async () => {
      if (characterUpdates.length > 0) await db.characters.bulkPut(characterUpdates)
      await db.character_groups.delete(groupId)
      if (group.sync_status !== "pending") {
        await db.sync_queue.add({
          id: crypto.randomUUID(),
          table: "character_groups",
          entity_id: groupId,
          action: "delete",
          created_at: new Date().toISOString(),
        })
      }
    })
    const updatedById = new Map(characterUpdates.map((character) => [character.id, character] as const))
    set((currentState) => ({
      groups: currentState.groups.filter((entry) => entry.id !== groupId),
      characters: sortCharacters(currentState.characters.map((character) => updatedById.get(character.id) ?? character)),
      activeGroupId: currentState.activeGroupId === groupId ? "all" : currentState.activeGroupId,
    }))
  },

  moveCharacter: async (characterId, groupId, beforeCharacterId) => {
    const characters = get().characters
    const moving = characters.find((character) => character.id === characterId)
    if (!moving) return
    const targetGroupId = groupId ?? null
    const siblings = sortCharacters(characters.filter((character) =>
      (character.group_id ?? null) === targetGroupId && character.id !== characterId,
    ))
    const targetIndex = beforeCharacterId ? siblings.findIndex((character) => character.id === beforeCharacterId) : -1
    siblings.splice(targetIndex >= 0 ? targetIndex : siblings.length, 0, moving)
    const updates = siblings.map((character, index) => markDirty({
      ...character,
      group_id: targetGroupId,
      roster_order: index,
    }))
    await db.characters.bulkPut(updates)
    const updatedById = new Map(updates.map((character) => [character.id, character] as const))
    set({ characters: sortCharacters(characters.map((character) => updatedById.get(character.id) ?? character)) })
  },

  /**
   * Deletes all character-owned rows locally and queues remote deletes in FK-safe
   * order. The perk-module table is removed before its owning perks and modules.
   * Two singleton stat tables are keyed by character_id rather than id.
   */
  deleteCharacter: async (characterId) => {
    const character = await db.characters.get(characterId)
    if (!character) return

    await db.transaction(
      "rw",
      [
        db.characters,
        db.character_stats,
        db.character_secondary_stats,
        db.character_skills,
        db.character_skill_modules,
        db.character_skill_restrictions,
        db.character_perk_modules,
        db.character_modules,
        db.character_constellation_progress,
        db.character_unlocked_cores,
        db.character_items,
        db.character_inventory_ui_states,
        db.character_jobs,
        db.character_perks,
        db.character_archetypes,
        db.stat_modifiers,
        db.sync_queue,
      ],
      async () => {
        const [skills, modules, perkModules, progress, unlockedCores, items, jobs, perks, archetypes, modifiers, stats, secondary] = await Promise.all([
          db.character_skills.where({ character_id: characterId }).toArray(),
          db.character_modules.where({ character_id: characterId }).toArray(),
          db.character_perk_modules.where({ character_id: characterId }).toArray(),
          db.character_constellation_progress.where({ character_id: characterId }).toArray(),
          db.character_unlocked_cores.where({ character_id: characterId }).toArray(),
          db.character_items.where({ character_id: characterId }).toArray(),
          db.character_jobs.where({ character_id: characterId }).toArray(),
          db.character_perks.where({ character_id: characterId }).toArray(),
          db.character_archetypes.where({ character_id: characterId }).toArray(),
          db.stat_modifiers.where({ character_id: characterId }).toArray(),
          db.character_stats.get(characterId),
          db.character_secondary_stats.get(characterId),
        ])
        const skillIds = skills.map((skill) => skill.id)
        const skillModules = skillIds.length
          ? await db.character_skill_modules.where("character_skill_id").anyOf(skillIds).toArray()
          : []
        const skillRestrictions = skillIds.length
          ? await db.character_skill_restrictions.where("character_skill_id").anyOf(skillIds).toArray()
          : []

        let deleteSequence = 0
        const queueDelete = async (table: string, rows: Array<{ id?: string; sync_status?: string }>, keyColumn = "id") => {
          for (const row of rows) {
            const entityId = keyColumn === "character_id" ? characterId : row.id
            if (!entityId) continue
            await db.sync_queue.add({
              id: crypto.randomUUID(),
              table,
              entity_id: entityId,
              key_column: keyColumn,
              action: "delete",
              created_at: new Date(Date.now() + deleteSequence++).toISOString(),
            })
          }
        }

        // Delete dependents before their owning skill/perk/module records and character row.
        await queueDelete("character_skill_modules", skillModules)
        await queueDelete("character_skill_restrictions", skillRestrictions)
        await queueDelete("character_skills", skills)
        await queueDelete("character_perk_modules", perkModules)
        await queueDelete("character_modules", modules)
        await queueDelete("character_constellation_progress", progress)
        await queueDelete("character_unlocked_cores", unlockedCores)
        await queueDelete("character_items", items)
        await queueDelete("character_jobs", jobs)
        await queueDelete("character_perks", perks)
        await queueDelete("character_archetypes", archetypes)
        await queueDelete("stat_modifiers", modifiers)
        if (stats) await queueDelete("character_stats", [{ ...stats, id: characterId }], "character_id")
        if (secondary) await queueDelete("character_secondary_stats", [{ ...secondary, id: characterId }], "character_id")
        await queueDelete("characters", [{ ...character, id: characterId }])

        if (skillModules.length) await db.character_skill_modules.bulkDelete(skillModules.map((row) => row.id))
        if (skillRestrictions.length) await db.character_skill_restrictions.bulkDelete(skillRestrictions.map((row) => row.id))
        if (skills.length) await db.character_skills.bulkDelete(skillIds)
        await db.character_perk_modules.where({ character_id: characterId }).delete()
        await db.character_modules.where({ character_id: characterId }).delete()
        await db.character_constellation_progress.where({ character_id: characterId }).delete()
        await db.character_unlocked_cores.where({ character_id: characterId }).delete()
        await db.character_items.where({ character_id: characterId }).delete()
        await db.character_inventory_ui_states.where({ character_id: characterId }).delete()
        await db.character_jobs.where({ character_id: characterId }).delete()
        await db.character_perks.where({ character_id: characterId }).delete()
        await db.character_archetypes.where({ character_id: characterId }).delete()
        await db.stat_modifiers.where({ character_id: characterId }).delete()
        await db.character_stats.delete(characterId)
        await db.character_secondary_stats.delete(characterId)
        await db.characters.delete(characterId)
      },
    )

    set((state) => {
      const characters = state.characters.filter((entry) => entry.id !== characterId)
      const selectedCharacterId = state.selectedCharacterId === characterId
        ? sortCharacters(characters)[0]?.id ?? null
        : state.selectedCharacterId
      return { characters: sortCharacters(characters), selectedCharacterId }
    })
  },

  patchCharacter: (characterId, partial) => set((state) => ({
    characters: state.characters.map((character) =>
      character.id === characterId ? { ...character, ...partial } : character,
    ),
  })),

  clear: () => set({
    characters: [],
    groups: [],
    selectedCharacterId: null,
    activeGroupId: "all",
    isLoading: false,
    error: null,
  }),
}))
