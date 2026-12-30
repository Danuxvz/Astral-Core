import type { ItemCardProps, StatKey } from "../../../../types/Types"
import type { PublishedCharacterSummary } from "../../../../services/CharacterPublishingService"
import CreatorBadge from "../../../ui/CreatorBadge"
import StatDie from "../../../ui/StatDie"
import Tag from "../../../ui/Tag"
import RichText from "../../../ui/RichText"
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
  const hasHp = Number.isFinite(item.resources.hpMaximum) && item.resources.hpMaximum > 0
  const hasEp = Number.isFinite(item.resources.epMaximum) && item.resources.epMaximum > 0

  return (
    <button type="button" className={`module-card character-catalog-item${selected ? " is-selected" : ""}`} onClick={onClick}>
      <div className="module-card-top character-catalog-item-top">
        {item.image_url ? (
          <img className="character-catalog-item-image" src={item.image_url} alt="" loading="lazy" />
        ) : null}
        <span className="module-card-name">{item.name}</span>
        <span className="module-card-constellation">{item.character_kind === "npc" ? "NPC" : "Character"}</span>
      </div>
      {item.description && <div className="module-card-description">{item.character_kind === "npc" ? <RichText text={item.description} /> : item.description}</div>}
      {(hasHp || hasEp) && <div className="character-catalog-resources">
        {hasHp && <ResourceBar label="HP" current={item.resources.hpCurrent} maximum={item.resources.hpMaximum} kind="hp" />}
        {hasEp && <ResourceBar label="EP" current={item.resources.epCurrent} maximum={item.resources.epMaximum} kind="ep" />}
      </div>}
      <div className="character-catalog-primary-stats" aria-label="Primary stats">
        {stats.map(({ key, value }) => <span className="character-catalog-primary-stat" key={key}><StatDie stat={key} size={16} /><strong>d{value}</strong></span>)}
      </div>
      {item.tags.length > 0 && (
        <div className="module-card-tags">
          {item.tags.slice(0, 4).map((tag) => <Tag key={tag} slug={tag.toLocaleLowerCase()} nonInteractive />)}
          {item.tags.length > 4 && <span className="module-card-tags-more">+{item.tags.length - 4}</span>}
        </div>
      )}
      <CreatorBadge createdBy={item.created_by} creatorTag={item.creator_tag} variant="card" />
    </button>
  )
}
