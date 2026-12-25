import type { Character, CharacterGroup, CharacterGroupFilter } from "../character/Character"
import type { LocalContent } from "../local/Sync"

export interface CharacterSidebarProps {
  characters: LocalContent<Character>[]
  groups: LocalContent<CharacterGroup>[]
  activeGroupId: CharacterGroupFilter
  selectedCharacterId: string | null
  open: boolean
  onClose: () => void
  onSelect: (id: string) => void
  onSelectGroup: (groupId: CharacterGroupFilter) => void
  onCreateGroup: (name: string) => Promise<void>
  onDeleteGroup: (groupId: string) => Promise<void>
  onMoveCharacter: (characterId: string, groupId: string | null, beforeCharacterId?: string) => Promise<void>
  onCreateCharacter: () => void
  onDeleteCharacter: (characterId: string, name: string) => Promise<void>
  onMainMenu: () => void
  canCreateCharacter: boolean
}


export interface CharacterSectionContentProps {
  section: import("../character/Character").CharacterSection
  onPublishableChange: (publishable: boolean) => Promise<void>
}
