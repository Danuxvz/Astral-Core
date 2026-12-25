import { create } from "zustand"
import { db } from "../db/Dexie"
import type { Character, CharacterGroup, LocalContent } from "../types/Types"
import { markDirty } from "./syncHelper"

export type CharacterGroupFilter = "all" | string

interface CharacterManagerState {
  characters: LocalContent<Character>[]
  groups: LocalContent<CharacterGroup>[]
  selectedCharacterId: string | null
  activeGroupId: CharacterGroupFilter
  isLoading: boolean
  error: string | null
  loadCharacters: (userId: string) => Promise<void>
  selectCharacter: (characterId: string | null) => void
  setActiveGroup: (groupId: CharacterGroupFilter) => void
  createGroup: (userId: string, name: string) => Promise<string>
  deleteGroup: (groupId: string) => Promise<void>
  moveCharacter: (characterId: string, groupId: string | null, beforeCharacterId?: string) => Promise<void>
  patchCharacter: (characterId: string, partial: Partial<Character>) => void
  clear: () => void
}

const sortCharacters = (characters: LocalContent<Character>[]) =>
  [...characters].sort((a, b) =>
    (a.roster_order ?? 0) - (b.roster_order ?? 0) || a.name.localeCompare(b.name)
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
      const sortedCharacters = sortCharacters(characters)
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

    // Preserve the characters. Removing a group moves its members into the
    // ungrouped portion of All, instead of deleting any character records.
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

      // A group that was never synced has no remote row to remove. All other
      // states enqueue deletion so it is retried on the next sync.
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
    const siblings = sortCharacters(
      characters.filter((character) => (character.group_id ?? null) === targetGroupId && character.id !== characterId)
    )
    const targetIndex = beforeCharacterId
      ? siblings.findIndex((character) => character.id === beforeCharacterId)
      : -1
    const insertAt = targetIndex >= 0 ? targetIndex : siblings.length
    siblings.splice(insertAt, 0, moving)

    const updates = siblings.map((character, index) => markDirty({
      ...character,
      group_id: targetGroupId,
      roster_order: index,
    }))
    await db.characters.bulkPut(updates)

    const updatedById = new Map(updates.map((character) => [character.id, character] as const))
    set({ characters: sortCharacters(characters.map((character) => updatedById.get(character.id) ?? character)) })
  },

  patchCharacter: (characterId, partial) => set((state) => ({
    characters: state.characters.map((character) =>
      character.id === characterId ? { ...character, ...partial } : character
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
