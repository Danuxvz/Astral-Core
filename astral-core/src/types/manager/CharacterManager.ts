import type { Character, CharacterGroup, CharacterGroupFilter } from "../character/Character"
import type { LocalContent } from "../local/Sync"

export interface CharacterManagerState {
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
  deleteCharacter: (characterId: string) => Promise<void>
  patchCharacter: (characterId: string, partial: Partial<Character>) => void
  clear: () => void
}
