import type { ItemCardProps } from "../../../../types/Types"
import type { PublishedCharacterSummary } from "../../../../services/CharacterPublishingService"
import CreatorBadge from "../../../ui/CreatorBadge"
import "../../../styles/ItemCard.scss"

export default function NpcStudioItemCard({ item, selected, onClick }: ItemCardProps<PublishedCharacterSummary>) {
  return (
    <button type="button" className={`module-card npc-studio-item-card${selected ? " is-selected" : ""}`} onClick={onClick}>
      <div className="module-card-top character-catalog-item-top">
        {item.image_url ? (
          <img className="character-catalog-item-image" src={item.image_url} alt="" loading="lazy" />
        ) : (
          <span className="character-catalog-item-image is-empty" aria-hidden="true">{item.name.slice(0, 1).toUpperCase()}</span>
        )}
        <span className="module-card-name">{item.name}</span>
        <span className="module-card-constellation">{item.status === "active" ? "Published" : "Private"}</span>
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
