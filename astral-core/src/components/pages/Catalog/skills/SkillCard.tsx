import type { ItemCardProps, SkillWithModules } from "../../../../types/Types"
import SlotGrid from "../../../ui/SlotGrid"
import BatteryIcon from "../../../ui/BatteryIcon"
import "../../../styles/ItemCard.scss"

export default function SkillCard({
  item,
  selected,
  onClick,
}: ItemCardProps<SkillWithModules>) {
  const filledCount = item.modules.filter(Boolean).length

  return (
    <button
      type="button"
      className={
        "module-card skill-card" +
        (selected ? " is-selected" : "") +
        (item.isDraft ? " skill-card--draft" : "")
      }
      onClick={onClick}
    >
      <div className="module-card-top">
        <span className="module-card-name">{item.name || "(sin nombre)"}</span>
        {item.isDraft && (
          <span className="skill-card-draft-badge">draft</span>
        )}
        <span className="skill-card-costs">
          <span className="skill-card-sp">{item.spCost} SP</span>
          {item.epCost > 0 && (
            <span className="skill-card-ep">
              <BatteryIcon size={11} />
              {item.epCost}
            </span>
          )}
        </span>
      </div>

      <div className="skill-card-slots">
        <SlotGrid slots={item.modules} mode="view" flat />
      </div>

      <div className="skill-card-meta">
        <span className="skill-card-stats">
          {item.stat_a.toUpperCase()} + {item.stat_b.toUpperCase()}
        </span>
        <span className="skill-card-slot-count">
          {filledCount} / {item.slots}
        </span>
      </div>
    </button>
  )
}