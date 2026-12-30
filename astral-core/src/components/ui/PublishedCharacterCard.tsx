import type { PublishedCharacterSummary } from "../../services/CharacterPublishingService"

interface PublishedCharacterCardProps {
  character: PublishedCharacterSummary
  actionLabel?: string
  onAction?: () => void
  actionDisabled?: boolean
  actionBusy?: boolean
}

function NameList({ label, values }: { label: string; values: string[] }) {
  if (!values.length) return null
  return <div className="published-character-list-row"><strong>{label}</strong><span>{values.join(" · ")}</span></div>
}

export default function PublishedCharacterCard({ character, actionLabel, onAction, actionDisabled = false, actionBusy = false }: PublishedCharacterCardProps) {
  return (
    <article className={`published-character-card${character.character_kind === "npc" ? " is-npc" : ""}`}>
      <header className="published-character-card-header">
        {character.image_url ? <img className="published-character-portrait" src={character.image_url} alt={`${character.name} portrait`} loading="lazy" /> : <div className="published-character-portrait is-empty" aria-hidden="true">{character.name.slice(0, 1).toUpperCase()}</div>}
        <div className="published-character-heading">
          <span className="published-character-kind">{character.character_kind === "npc" ? "NPC" : "Character"}</span>
          <h2>{character.name}</h2>
          {character.description && <p>{character.description}</p>}
          {character.tags.length > 0 && <div className="published-character-tags">{character.tags.map((tag) => <span key={tag}>{tag}</span>)}</div>}
        </div>
      </header>
      <div className="published-character-primary" aria-label="Primary stats">
        {(["MIG", "DEX", "WLP", "INT", "STL"] as const).map((stat) => {
          const key = `${stat.toLowerCase()}_dice` as keyof typeof character.primary
          return <div key={stat}><strong>d{character.primary[key]}</strong><span>{stat}</span></div>
        })}
      </div>
      {character.secondary.length > 0 && <div className="published-character-secondary">
        {character.secondary.map((stat) => <div key={stat.id}><strong>{stat.value}</strong><span>{stat.label}</span></div>)}
      </div>}
      <div className="published-character-lists">
        <NameList label="Perks" values={character.perks} />
        <NameList label="Skills" values={character.skills} />
        <NameList label="Equipped" values={character.equipment} />
      </div>
      {actionLabel && onAction && <footer className="published-character-card-actions"><button type="button" onClick={onAction} disabled={actionDisabled || actionBusy}>{actionBusy ? "Importing…" : actionLabel}</button></footer>}
    </article>
  )
}
