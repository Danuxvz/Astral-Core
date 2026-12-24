import type { Character } from "../../../types/Types"
import type { LocalContent } from "../../../types/Types"

interface CharacterSidebarProps {
  characters: LocalContent<Character>[]
  selectedCharacterId: string | null
  open: boolean
  onClose: () => void
  onSelect: (id: string) => void
  onCreateCharacter: () => void
  canCreateCharacter: boolean
}

export default function CharacterSidebar({
  characters,
  selectedCharacterId,
  open,
  onClose,
  onSelect,
  onCreateCharacter,
  canCreateCharacter,
}: CharacterSidebarProps) {
  return (
    <>
      <button
        type="button"
        className={`character-sidebar-backdrop${open ? " is-open" : ""}`}
        aria-label="Close character selector"
        tabIndex={open ? 0 : -1}
        onClick={onClose}
      />
      <aside className={`character-sidebar${open ? " is-open" : ""}`} aria-hidden={!open}>
        <div className="character-sidebar-header">
          <div>
            <span className="character-sidebar-eyebrow">Your roster</span>
            <h2>Characters</h2>
          </div>
        </div>

        <div className="character-sidebar-list">
          {characters.length === 0 ? (
            <p className="character-sidebar-empty">Your characters will appear here.</p>
          ) : (
            characters.map((character) => (
              <button
                key={character.id}
                type="button"
                className={`character-sidebar-item${selectedCharacterId === character.id ? " is-selected" : ""}`}
                onClick={() => {
                  onSelect(character.id)
                  onClose()
                }}
              >
                <span className="character-sidebar-avatar">
                  {character.image_url ? <img src={character.image_url} alt="" /> : <span>{character.name.slice(0, 1).toUpperCase()}</span>}
                </span>
                <span className="character-sidebar-name">{character.name || "Unnamed character"}</span>
                {selectedCharacterId === character.id && <span className="character-sidebar-current" aria-label="Selected">●</span>}
              </button>
            ))
          )}
        </div>

        <div className="character-sidebar-footer">
          <button type="button" className="character-create-button character-create-button-wide" onClick={onCreateCharacter} disabled={!canCreateCharacter}>
            <span aria-hidden="true">＋</span> Create new character
          </button>
        </div>
      </aside>
    </>
  )
}
