import type { Module } from "../../types/core/Module"
import { getSkillDamageType } from "../../services/skillModuleRules"
import PhysicalSkillIcon from "../../assets/icons/PhysicalSkillIcon.png"
import MagicalSkillIcon from "../../assets/icons/MagicalSkillIcon.png"
import "../styles/SkillTypeIcon.scss"

interface SkillTypeIconProps {
  modules: readonly (Module | null | undefined)[]
}

export default function SkillTypeIcon({ modules }: SkillTypeIconProps) {
  const damageType = getSkillDamageType(modules)
  if (!damageType) return null

  const label = damageType === "physical" ? "Physical skill" : "Magical skill"

  return (
    <span
      className={`skill-type-icon skill-type-icon--${damageType}`}
      role="img"
      aria-label={label}
      title={label}
    >
      {damageType === "physical" ? (
        <img src={PhysicalSkillIcon} alt="" aria-hidden="true" />
      ) : (
        <img src={MagicalSkillIcon} alt="" aria-hidden="true" />
      )}
    </span>
  )
}
