import type { ItemCardProps } from "../../../../types/Types"
import type { Tag } from "../../../../types/Types"
import TagPreview from "../../../ui/TagPreview"
import CreatorBadge from "../../../ui/CreatorBadge"
import "../../../styles/ItemCard.scss"

export default function TagItemCard({
  item,
  selected,
  onClick,
}: ItemCardProps<Tag>) {
  return (
    <button
      type="button"
      className={
        "module-card tag-card" +
        (selected ? " is-selected" : "") +
        (item.isDraft ? " skill-card--draft" : "")
      }
      onClick={onClick}
    >
      <div className="tag-card-row">
        <TagPreview
          name={item.name}
          slug={item.slug}
          category={item.category}
          bgColor={item.bg_color}
          textColor={item.text_color}
          borderColor={item.border_color}
        />
        {item.isDraft && (
          <span className="skill-card-draft-badge">draft</span>
        )}
        <span className="tag-card-slug" title={`slug: ${item.slug}`}>
          {item.slug || "(sin slug)"}
        </span>
      </div>

      {!item.isDraft && (
        <CreatorBadge
          createdBy={item.created_by}
          creatorTag={item.creator_tag}
          variant="card"
        />
      )}
    </button>
  )
}