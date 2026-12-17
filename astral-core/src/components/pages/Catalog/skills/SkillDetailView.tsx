import { useEffect, useState } from "react"
import type { SkillWithModules } from "../../../../types/Types"
import SlotGrid from "../../../ui/SlotGrid"
import SlotListView from "../../../ui/SlotListView"
import RichText from "../../../ui/RichText"
import BatteryIcon from "../../../ui/BatteryIcon"
import StatDie from "../../../ui/StatDie"
import { useSkillRestrictionStore } from "../../../../db/store/SkillRestrictionStore"
import "../../../styles/DetailPanel.scss"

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

  return (
    <article className="module-detail skill-detail">
      <header className="module-detail-header">
        <h2 className="module-detail-name">{item.name}</h2>

        <span className="skill-detail-stats">
          <StatDie stat={item.stat_a} size={22} />
          <span className="skill-detail-stat-plus">+</span>
          <StatDie stat={item.stat_b} size={22} />
        </span>

        <div className="skill-detail-costs">
          <span className="skill-detail-sp">{item.spCost} SP</span>
          {item.epCost > 0 && (
            <span className="skill-detail-ep">
              <BatteryIcon size={14} />
              {item.epCost} EP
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
    </article>
  )
}