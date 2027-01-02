import type { Item } from "../../../../types/Types"
import ModuleIcon from "../../../ui/ModuleIcon"
import RichText from "../../../ui/RichText"
import Tag from "../../../ui/Tag"
import SlotGrid, { type GridSlot } from "../../../ui/SlotGrid"
import SkillCompactDetailView from "../skills/SkillCompactDetailView"
import "../../../styles/DetailPanel.scss"
import "../../../styles/ItemsCatalog.scss"
import "../../../styles/ItemRpValues.scss"

interface ItemDetailProps {
  item: Item
}

function toGridSlots(item: Item): GridSlot[] {
  return (item.modules ?? []).map((module, index) => ({
    id: `item-${item.id}-${module.id}-${index}`,
    skill_id: item.id,
    module_id: module.id,
    position: index,
    sp_cost: module.tier,
    module,
  }))
}

export default function ItemDetail({ item }: ItemDetailProps) {
  const skills = item.skills ?? []
  const modules = item.modules ?? []
  const passiveEffects = item.passive_effects_data ?? []
  const statModifiers = item.stat_modifiers_data ?? []
  const rpCost = Number(item.rp_cost ?? 0)
  const rpMerit = Number(item.rp_merit ?? 0)

  const hasTagsOrPassiveEffects = Boolean(
    item.tags?.length ||
    (
      item.item_type === "equipment" &&
      (passiveEffects.length > 0 || statModifiers.length > 0)
    )
  )

  return (
    <article className="module-detail item-detail">
      <header className="module-detail-header">
        {item.icon && <div className="module-detail-icon"><ModuleIcon icon={item.icon} alt="" size={64} /></div>}
        <h2 className="module-detail-name">{item.name}</h2>
        <span className="item-detail-type">{item.item_type}</span>
      </header>

      {(rpCost > 0 || rpMerit > 0) && <section className="item-detail-rp-values">
        <h3 className="item-detail-section-title">RP Merit and Cost</h3>
        <div>
          {rpMerit > 0 && <span><small>Merit</small><strong>{rpMerit} RP</strong></span>}
          {rpCost > 0 && <span><small>Cost</small><strong>{rpCost} RP</strong></span>}
        </div>
        {rpMerit > 0 && <p>Merit is the reputation required to claim this item without paying its RP Cost.</p>}
      </section>}

      {hasTagsOrPassiveEffects && (
        <section className="item-detail-section">
          <h3 className="item-detail-section-title">Passive Effects</h3>
          {item.tags?.length ? <div className="item-detail-tags">{item.tags.map((slug) => <Tag key={slug} slug={slug} nonInteractive />)}</div> : null}
          {item.item_type === "equipment" && statModifiers.length > 0 && <div className="item-detail-stat-modifiers">{statModifiers.map((modifier) => (
            <span key={modifier.id}>{modifier.stat.toUpperCase()} {modifier.value > 0 ? "+" : ""}{modifier.value}</span>
          ))}</div>}
          {item.item_type === "equipment" && passiveEffects.length > 0 && <div className="item-detail-passive-list">{passiveEffects.map((effect) => (
            <div className="item-detail-passive" key={effect.id}>
              {effect.title && <h4>{effect.title}</h4>}
              {effect.description && <RichText text={effect.description} />}
            </div>
          ))}</div>}
        </section>
      )}

      {(item.item_type === "equipment" || item.item_type === "consumable") && skills.length > 0 && (
        <section className="item-detail-section">
          <h3 className="item-detail-section-title">Active effects</h3>
          <div className="item-detail-skill-details">{skills.map((skill) => (
            <div className="item-detail-skill-detail" key={skill.id}><SkillCompactDetailView item={skill} /></div>
          ))}</div>
        </section>
      )}

      {item.item_type === "component" && modules.length > 0 && (
        <section className="item-detail-section">
          <h3 className="item-detail-section-title">Modules</h3>
          <SlotGrid slots={toGridSlots(item)} mode="view" flat colorlessIcons />
        </section>
      )}

      {item.description && <section className="item-detail-description">
        <h3 className="item-detail-section-title">Description</h3>
        <RichText text={item.description} />
      </section>}
    </article>
  )
}
