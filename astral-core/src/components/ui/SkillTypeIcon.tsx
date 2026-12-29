import type { Module } from "../../types/core/Module"
import { getSkillDamageType } from "../../services/skillModuleRules"
import PhysicalSkillIcon from "../../assets/icons/PhysicalSkillIcon.svg"
import MagicalSkillIcon from "../../assets/icons/MagicalSkillIcon"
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
        <MagicalSkillIcon aria-hidden="true" />
      )}
    </span>
  )
}
