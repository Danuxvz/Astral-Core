import { create } from "zustand"
import { db } from "../db/Dexie"
import type { Character } from "../types/Types"
import type { LocalContent } from "../types/Types"

interface CharacterManagerState {
  characters: LocalContent<Character>[]
  selectedCharacterId: string | null
  isLoading: boolean
  error: string | null
  loadCharacters: (userId: string) => Promise<void>
  selectCharacter: (characterId: string | null) => void
  clear: () => void
}

export const useCharacterManagerStore = create<CharacterManagerState>((set, get) => ({
  characters: [],
  selectedCharacterId: null,
  isLoading: false,
  error: null,

  loadCharacters: async (userId) => {
    set({ isLoading: true, error: null })
    try {
      const characters = await db.characters.where({ user_id: userId }).toArray()
      characters.sort((a, b) => a.name.localeCompare(b.name))
      const currentId = get().selectedCharacterId
      const selectedCharacterId = characters.some((character) => character.id === currentId)
        ? currentId
        : characters[0]?.id ?? null
      set({ characters, selectedCharacterId, isLoading: false })
    } catch (error) {
      console.error("Failed to load character list", error)
      set({ error: "Unable to load characters.", isLoading: false })
    }
  },

  selectCharacter: (selectedCharacterId) => set({ selectedCharacterId }),
  clear: () => set({ characters: [], selectedCharacterId: null, isLoading: false, error: null }),
}))
