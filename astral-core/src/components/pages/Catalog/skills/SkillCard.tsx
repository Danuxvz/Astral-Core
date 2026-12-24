import type { ItemCardProps, SkillWithModules } from "../../../../types/Types"
import SlotGrid from "../../../ui/SlotGrid"
import BatteryIcon from "../../../ui/BatteryIcon"
import StatDie from "../../../ui/StatDie"
import SkillTypeIcon from "../../../ui/SkillTypeIcon"
import {
  getSkillModuleEpCost,
  getSkillStatRequirements,
} from "../../../../services/skillModuleRules"
import CreatorBadge from "../../../ui/CreatorBadge"
import "../../../styles/ItemCard.scss"

export default function SkillCard({
  item,
  selected,
  onClick,
}: ItemCardProps<SkillWithModules>) {
  const filledCount = item.modules.filter(Boolean).length
  const modules = item.modules.map((slot) => slot?.module ?? null)
  const statRequirements = getSkillStatRequirements(modules)
  const statA = statRequirements[0] ?? item.stat_a
  const statB = statRequirements[1] ?? item.stat_b
  const totalEP = Math.round(
    ((item.epCost ?? 0) + (item.isDraft ? getSkillModuleEpCost(modules) : 0)) * 100
  ) / 100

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
        <SkillTypeIcon modules={modules} />
        <span className="module-card-name">{item.name || "(sin nombre)"}</span>
        {item.isDraft && (
          <span className="skill-card-draft-badge">draft</span>
        )}
        <span className="skill-card-costs">
          <span className="skill-card-sp">{item.spCost} SP</span>
          {totalEP !== 0 && (
            <span className="skill-card-ep">
              <BatteryIcon fill={1} size={12} />
              {totalEP} EP
            </span>
          )}
        </span>
      </div>

      <div className="skill-card-slots">
        <SlotGrid slots={item.modules} mode="view" flat />
      </div>

      <div className="skill-card-meta">
        <span className="skill-card-stats">
          <StatDie stat={statA} size={24} />
          +
          <StatDie stat={statB} size={24} />
        </span>
        <span className="skill-card-slot-count">
          {filledCount} / {item.slots}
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
