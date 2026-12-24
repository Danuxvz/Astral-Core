import type { Character } from "../../../types/Types"
import type { LocalContent } from "../../../types/Types"

interface CharacterOverviewProps {
  character: LocalContent<Character> | null
  onCreateCharacter: () => void
  canCreateCharacter: boolean
}

export default function CharacterOverview({ character, onCreateCharacter, canCreateCharacter }: CharacterOverviewProps) {
  if (!character) {
    return (
      <section className="character-overview character-overview-empty">
        <div className="character-overview-empty-copy">
          <h1>No character selected</h1>
          <p>Select a character from your roster to open its sheet.</p>
          <button type="button" className="character-create-button" onClick={onCreateCharacter} disabled={!canCreateCharacter}>Create new character</button>
        </div>
      </section>
    )
  }

  return (
    <section className="character-overview">
      <div className="character-overview-identity">
        <div className="character-portrait">
          {character.image_url
            ? <img src={character.image_url} alt={`${character.name} portrait`} />
            : <span>{character.name.slice(0, 1).toUpperCase()}</span>}
        </div>
        <div className="character-overview-name">
          <span className="character-overview-eyebrow">Active character</span>
          <h1>{character.name || "Unnamed character"}</h1>
          <div className="character-overview-meta">
            {(character.alignments ?? []).map((alignment) => <span key={alignment}>{alignment}</span>)}
          </div>
        </div>
      </div>
    </section>
  )
}
