import type { Item, ItemType } from "../../../../types/Types"
import type { ItemCardProps } from "../../../../types/Types"
import ModuleIcon from "../../../ui/ModuleIcon"
import CreatorBadge from "../../../ui/CreatorBadge"
import "../../../styles/ItemCard.scss"
import "../../../styles/ItemRpValues.scss"

const TYPE_LABELS: Record<ItemType, string> = { equipment: "Equipment", consumable: "Consumable", component: "Component" }

export default function ItemItemCard({ item, selected, onClick }: ItemCardProps<Item>) {
  const linkedCount = item.item_type === "component"
    ? item.module_ids?.length ?? item.modules?.length ?? 0
    : item.skill_ids?.length ?? item.skills?.length ?? (item.skill_id ? 1 : 0)
  const rpCost = Number(item.rp_cost ?? 0)
  const rpMerit = Number(item.rp_merit ?? 0)

  return (
    <button type="button" className={`module-card item-card${selected ? " is-selected" : ""}${item.isDraft ? " skill-card--draft" : ""}`} onClick={onClick}>
      <div className="module-card-top">
        {item.icon && <ModuleIcon icon={item.icon} alt="" size={28} />}
        <span className="module-card-name">{item.name || "(unnamed item)"}</span>
        {item.isDraft && <span className="skill-card-draft-badge">draft</span>}
        <span className="item-card-type">{TYPE_LABELS[item.item_type]}</span>
      </div>
      <div className="item-card-meta">
        {linkedCount > 0 && <span>{linkedCount} {item.item_type === "component" ? "modules" : "skills"}</span>}
        {item.item_type === "equipment" && (item.passive_effects_data?.length ?? 0) > 0 && <span>{item.passive_effects_data!.length} passive effects</span>}
        {item.item_type === "equipment" && (item.stat_modifiers_data?.length ?? 0) > 0 && <span>{item.stat_modifiers_data!.length} stat bonuses</span>}
        {rpMerit > 0 && <span className="item-card-rp-value">RPM: {rpMerit}</span>}
        {rpCost > 0 && <span className="item-card-rp-value">RPC: {rpCost}</span>}
      </div>
      {!item.isDraft && <CreatorBadge createdBy={item.created_by} creatorTag={item.creator_tag} variant="card" />}
    </button>
  )
}
