import { useEffect, useState } from "react"
import type { Module, SkillWithModules } from "../../../../types/Types"
import SlotGrid from "../../../ui/SlotGrid"
import SlotListView from "../../../ui/SlotListView"
import RichText from "../../../ui/RichText"
import BatteryIcon from "../../../ui/BatteryIcon"
import StatDie from "../../../ui/StatDie"
import SkillTypeIcon from "../../../ui/SkillTypeIcon"
import ModuleTagList, { getModuleTagEntries } from "../../../ui/ModuleTagList"
import {
  getSkillModuleEpCost,
  getSkillStatRequirements,
} from "../../../../services/skillModuleRules"
import { useSkillRestrictionStore } from "../../../../db/store/SkillRestrictionStore"
import "../../../styles/DetailPanel.scss"
import "../../../styles/SkillModuleTags.scss"

interface SkillDetailViewProps {
  item: SkillWithModules
}

export default function SkillDetailView({ item }: SkillDetailViewProps) {
  const [detailed, setDetailed] = useState(false)

  const loaded = useSkillRestrictionStore((s) => s.loaded)
  const loadDefs = useSkillRestrictionStore((s) => s.load)
  const byId = useSkillRestrictionStore((s) => s.byId)

  useEffect(() => {
    if (!loaded) loadDefs()
  }, [loaded, loadDefs])

  const restrictionIds = item.restriction_ids ?? []
  const modules = item.modules.map((slot) => slot?.module ?? null)
  const statRequirements = getSkillStatRequirements(modules)
  const statA = statRequirements[0] ?? item.stat_a
  const statB = statRequirements[1] ?? item.stat_b
  const totalEP =
    Math.round(((item.epCost ?? 0) + getSkillModuleEpCost(modules)) * 100) / 100
  const seenModuleIds = new Set<string>()
  const modulesWithTags = modules.filter((module): module is Module => {
    if (!module || seenModuleIds.has(module.id)) return false
    if (getModuleTagEntries(module).length === 0) return false
    seenModuleIds.add(module.id)
    return true
  })

  return (
    <article className="module-detail skill-detail">
      <header className="module-detail-header">
        <SkillTypeIcon modules={modules} />
        <h2 className="module-detail-name">{item.name}</h2>

        <span className="skill-detail-stats">
          <StatDie stat={statA} size={22} />
          <span className="skill-detail-stat-plus">+</span>
          <StatDie stat={statB} size={22} />
        </span>

        <div className="skill-detail-costs">
          <span className="skill-detail-sp">{item.spCost} SP</span>
          {totalEP > 0 && (
            <span className="skill-detail-ep">
              <BatteryIcon size={14} />
              {totalEP} EP
            </span>
          )}
        </div>
      </header>

      <section className="skill-detail-slots">
        <div className="skill-detail-slots-header">
          <span className="skill-detail-slots-title">Módulos</span>
          <button
            type="button"
            className="skill-detail-view-toggle"
            onClick={() => setDetailed((v) => !v)}
          >
            {detailed ? "Vista compacta" : "Vista detallada"}
          </button>
        </div>

        {detailed ? (
          <SlotListView slots={item.modules} />
        ) : (
          <SlotGrid slots={item.modules} mode="view" />
        )}
      </section>

      {restrictionIds.length > 0 && (
        <section className="skill-detail-restrictions">
          <h3 className="skill-detail-section-title">Restricciones</h3>
          {restrictionIds.map((rid) => {
            const def = byId[rid]
            return (
              <div key={rid} className="skill-detail-restriction">
                <div className="skill-detail-restriction-name">
                  {def?.name ?? rid}
                </div>
                {def?.description && (
                  <div className="skill-detail-restriction-desc">
                    {def.description}
                  </div>
                )}
              </div>
            )
          })}
        </section>
      )}

      {item.description && (
        <section className="skill-detail-description">
          <h3 className="skill-detail-section-title">Descripción</h3>
          <RichText text={item.description} />
        </section>
      )}
            {modulesWithTags.length > 0 && (
        <section className="skill-detail-module-tags">
          <h3 className="skill-detail-section-title">Etiquetas de módulos</h3>
          <div className="skill-detail-module-tag-groups">
            {modulesWithTags.map((module) => (
              <div key={module.id} className="skill-detail-module-tag-group">
                <span className="skill-detail-module-tag-source">
                  {module.name}
                </span>
                <ModuleTagList module={module} className="skill-detail-module-tag-pills" />
              </div>
            ))}
          </div>
        </section>
      )}
    </article>
  )
}
