import type { ItemCardProps } from "../../../../types/Types"
import type { PublishedCharacterSummary } from "../../../../services/CharacterPublishingService"
import CreatorBadge from "../../../ui/CreatorBadge"
import Tag from "../../../ui/Tag"
import "../../../styles/ItemCard.scss"

export default function NpcStudioItemCard({ item, selected, onClick }: ItemCardProps<PublishedCharacterSummary>) {
  return (
    <button type="button" className={`module-card npc-studio-item-card${selected ? " is-selected" : ""}`} onClick={onClick}>
      <div className="module-card-top character-catalog-item-top">
        {item.image_url && <img className="character-catalog-item-image" src={item.image_url} alt="" loading="lazy" />}
        <span className="module-card-name">{item.name}</span>
        <span className="module-card-constellation">{item.status === "active" ? "Published" : "Private"}</span>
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
