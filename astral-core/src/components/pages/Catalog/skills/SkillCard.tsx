import type { SkillWithModules } from "../../../../types/Types"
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

interface SkillCardProps {
  item: SkillWithModules
  selected?: boolean
  onClick?: () => void
  compact?: boolean
}

export default function SkillCard({ item, selected = false, onClick, compact = false }: SkillCardProps) {
  const modules = item.modules.map((slot) => slot?.module ?? null)
  const statRequirements = getSkillStatRequirements(modules)
  const statA = statRequirements[0] ?? item.stat_a
  const statB = statRequirements[1] ?? item.stat_b
  const totalEP = Math.round(
    ((item.epCost ?? 0) + (item.isDraft ? getSkillModuleEpCost(modules) : 0)) * 100
  ) / 100
  const className =
    "module-card skill-card" +
    (selected ? " is-selected" : "") +
    (item.isDraft ? " skill-card--draft" : "") +
    (compact ? " skill-card--compact" : "")

  const content = (
    <>
      <div className="module-card-top">
        <SkillTypeIcon modules={modules} />
        <span className="module-card-name">{item.name || "(sin nombre)"}</span>
        {item.isDraft && <span className="skill-card-draft-badge">draft</span>}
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
        <SlotGrid slots={item.modules} mode="view" flat iconSize={compact ? 20 : 24} className={compact ? "slot-grid--compact" : ""} />
      </div>

      <div className="skill-card-meta">
        <span className="skill-card-stats">
          <StatDie stat={statA} size={compact ? 20 : 24} />
          +
          <StatDie stat={statB} size={compact ? 20 : 24} />
        </span>
      </div>

      {!compact && !item.isDraft && (
        <CreatorBadge
          createdBy={item.created_by}
          creatorTag={item.creator_tag}
          variant="card"
        />
      )}
    </>
  )

  if (onClick) {
    return (
      <button type="button" className={className} onClick={onClick}>
        {content}
      </button>
    )
  }

  return <article className={className + " skill-card--static"}>{content}</article>
}
