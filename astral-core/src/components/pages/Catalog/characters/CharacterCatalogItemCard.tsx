import type { ItemCardProps, StatKey } from "../../../../types/Types"
import type { PublishedCharacterSummary } from "../../../../services/CharacterPublishingService"
import CreatorBadge from "../../../ui/CreatorBadge"
import StatDie from "../../../ui/StatDie"
import "../../../styles/ItemCard.scss"

function ResourceBar({ label, current, maximum, kind }: { label: string; current: number; maximum: number; kind: "hp" | "ep" }) {
  const safeMax = Math.max(0, Number(maximum) || 0)
  const safeCurrent = Math.max(0, Number(current) || 0)
  const percentage = safeMax > 0 ? Math.min(100, safeCurrent / safeMax * 100) : 0
  return <div className={`character-catalog-resource character-catalog-resource--${kind}`}>
    <div className="character-catalog-resource-heading"><strong>{label}</strong><span>{safeCurrent} / {safeMax}</span></div>
    <div className="character-catalog-resource-track" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={safeMax} aria-valuenow={Math.min(safeCurrent, safeMax)}><span style={{ width: `${percentage}%` }} /></div>
  </div>
}

export default function CharacterCatalogItemCard({ item, selected, onClick }: ItemCardProps<PublishedCharacterSummary>) {
  const stats = [
    { key: "mig" as StatKey, value: item.primary.mig_dice },
    { key: "dex" as StatKey, value: item.primary.dex_dice },
    { key: "wlp" as StatKey, value: item.primary.wlp_dice },
    { key: "int" as StatKey, value: item.primary.int_dice },
    { key: "stl" as StatKey, value: item.primary.stl_dice },
  ]

  return (
    <button
      type="button"
      className={`module-card character-catalog-item${selected ? " is-selected" : ""}`}
      onClick={onClick}
    >
      <div className="module-card-top character-catalog-item-top">
        {item.image_url ? (
          <img className="character-catalog-item-image" src={item.image_url} alt="" loading="lazy" />
        ) : (
          <span className="character-catalog-item-image is-empty" aria-hidden="true">{item.name.slice(0, 1).toUpperCase()}</span>
        )}
        <span className="module-card-name">{item.name}</span>
        <span className="module-card-constellation">{item.character_kind === "npc" ? "NPC" : "Character"}</span>
      </div>
      {item.description && <span className="module-card-description">{item.description}</span>}
      <div className="character-catalog-resources">
        <ResourceBar label="HP" current={item.resources.hpCurrent} maximum={item.resources.hpMaximum} kind="hp" />
        <ResourceBar label="EP" current={item.resources.epCurrent} maximum={item.resources.epMaximum} kind="ep" />
      </div>
      <div className="character-catalog-primary-stats" aria-label="Primary stats">
        {stats.map(({ key, value }) => <span className="character-catalog-primary-stat" key={key}><StatDie stat={key} size={16} /><strong>d{value}</strong></span>)}
      </div>
      {item.tags.length > 0 && (
        <div className="module-card-tags">
          {item.tags.slice(0, 4).map((tag) => <span className="character-catalog-list-tag" key={tag}>{tag}</span>)}
          {item.tags.length > 4 && <span className="module-card-tags-more">+{item.tags.length - 4}</span>}
        </div>
      )}
      <CreatorBadge createdBy={item.created_by} creatorTag={item.creator_tag} variant="card" />
    </button>
  )
}
