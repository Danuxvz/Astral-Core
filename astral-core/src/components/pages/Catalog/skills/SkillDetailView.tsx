import { useEffect, useMemo, useState } from "react"
import type { Module, SkillRestrictionDef, SkillWithModules } from "../../../../types/Types"
import SlotGrid from "../../../ui/SlotGrid"
import SlotListView from "../../../ui/SlotListView"
import RichText from "../../../ui/RichText"
import BatteryIcon from "../../../ui/BatteryIcon"
import StatDie from "../../../ui/StatDie"
import SkillTypeIcon from "../../../ui/SkillTypeIcon"
import InvocationNpcSummary from "../../../ui/InvocationNpcSummary"
import SkillModuleTagDisplay from "../../../ui/SkillModuleTagDisplay"
import { getSkillStatRequirements } from "../../../../services/skillModuleRules"
import { useSkillRestrictionStore } from "../../../../db/store/SkillRestrictionStore"
import "../../../styles/DetailPanel.scss"

interface SkillDetailViewProps {
  item: SkillWithModules
  showTags?: boolean
  showSpCost?: boolean
  compact?: boolean
  initiallyDetailed?: boolean
  iconOnlyModuleToggle?: boolean
  showRestrictionTitle?: boolean
  /** Render a compact, collapsed-by-default card in the Character Skills list. */
  collapsible?: boolean
  restrictionDefinitions?: SkillRestrictionDef[]
}

export default function SkillDetailView({ item, showTags = true, showSpCost = true, compact = false, initiallyDetailed = false, iconOnlyModuleToggle = false, showRestrictionTitle = true, collapsible = false, restrictionDefinitions = [] }: SkillDetailViewProps) {
  const [detailed, setDetailed] = useState(initiallyDetailed)
  const [expanded, setExpanded] = useState(false)
  const isCollapsed = collapsible && !expanded
  const loaded = useSkillRestrictionStore((state) => state.loaded)
  const loadDefs = useSkillRestrictionStore((state) => state.load)
  const storeById = useSkillRestrictionStore((state) => state.byId)
  const byId = useMemo(() => ({ ...storeById, ...Object.fromEntries(restrictionDefinitions.map((restriction) => [restriction.id, restriction])) }), [storeById, restrictionDefinitions])

  useEffect(() => {
    if (!loaded) void loadDefs()
  }, [loaded, loadDefs])

  const restrictionIds = item.restriction_ids ?? []
  const modules = item.modules.map((slot) => slot?.module ?? null)
  const statRequirements = getSkillStatRequirements(modules)
  const statA = statRequirements[0] ?? item.stat_a
  const statB = statRequirements[1] ?? item.stat_b
  // epCost is already the full saved cost, so module EP must not be added twice.
  const totalEP = Math.round(Number(item.epCost ?? 0) * 100) / 100
  const invocationNpcs = [...new Set(modules.map((module) => module?.invocation_npc_id).filter((id): id is string => Boolean(id)))]
  const invocationModuleGroups = new Map<string, Module[]>()
  modules.forEach((module, index) => {
    if (!module?.invocation_npc_id) return
    const contents: Module[] = []
    for (let next = index + 1; next < modules.length; next += 1) {
      const candidate = modules[next]
      if (!candidate) continue
      // Stop at the next invocation; all intervening modules belong to this range.
      if (candidate.invocation_npc_id) break
      contents.push(candidate)
    }
    invocationModuleGroups.set(module.invocation_npc_id, contents)
  })

  return (
    <article className={`module-detail skill-detail${compact ? " skill-detail-compact" : ""}${collapsible ? ` skill-detail-collapsible ${isCollapsed ? "is-collapsed" : "is-expanded"}` : ""}`}>
      <header className="module-detail-header">
        <SkillTypeIcon modules={modules} />
        <h2 className="module-detail-name">{item.name}</h2>
        <span className="skill-detail-stats"><StatDie stat={statA} size={26} /><span className="skill-detail-stat-plus">+</span><StatDie stat={statB} size={26} /></span>
        <div className="skill-detail-costs">
          {!isCollapsed && showSpCost && <span className="skill-detail-sp">{item.spCost} SP</span>}
          {!isCollapsed && totalEP !== 0 && <span className="skill-detail-ep"><BatteryIcon size={14} />{totalEP} EP</span>}
        </div>
        {collapsible && <button
          type="button"
          className="skill-detail-collapse-toggle"
          onClick={() => setExpanded((value) => !value)}
          aria-expanded={expanded}
          aria-label={expanded ? `Collapse ${item.name}` : `Expand ${item.name}`}
          title={expanded ? "Collapse skill details" : "Expand skill details"}
        >
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
            <path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>}
      </header>
      <section className="skill-detail-slots">
        {iconOnlyModuleToggle ? (
          <div className="skill-detail-slot-content">
            {isCollapsed ? <SlotGrid slots={item.modules} mode="view" /> : detailed ? <SlotListView slots={item.modules} /> : <SlotGrid slots={item.modules} mode="view" />}
            {!isCollapsed && <button
              type="button"
              className={`skill-detail-view-toggle${detailed ? " is-expanded" : ""}`}
              onClick={() => setDetailed((value) => !value)}
              aria-label={detailed ? "Collapse module details" : "Expand module details"}
              aria-expanded={detailed}
              title={detailed ? "Collapse module details" : "Expand module details"}
            >
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false">
                <path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>}
          </div>
        ) : (
          <>
            <div className="skill-detail-slots-header">
              <span className="skill-detail-slots-title">Modules</span>
              <button type="button" className="skill-detail-view-toggle skill-detail-view-toggle--text" onClick={() => setDetailed((value) => !value)}>
                {detailed ? "Compact view" : "Detailed view"}
              </button>
            </div>
            {detailed ? <SlotListView slots={item.modules} /> : <SlotGrid slots={item.modules} mode="view" />}
          </>
        )}
      </section>
      {restrictionIds.length > 0 && (
        <section className="skill-detail-restrictions">
          {showRestrictionTitle && <h3 className="skill-detail-section-title">Restrictions</h3>}
          {restrictionIds.map((restrictionId) => {
            const definition = byId[restrictionId]
            return <div key={restrictionId} className="skill-detail-restriction"><div className="skill-detail-restriction-name">{definition?.name ?? restrictionId}</div>{!isCollapsed && definition?.description && <div className="skill-detail-restriction-desc">{definition.description}</div>}</div>
          })}
        </section>
      )}
      {!isCollapsed && item.description && <section className="skill-detail-description"><h3 className="skill-detail-section-title">Description</h3><span className="skill-detail-section-text"><RichText text={item.description} /></span></section>}
      {!isCollapsed && showTags && <SkillModuleTagDisplay modules={modules} />}
      {!isCollapsed && invocationNpcs.map((npcId) => <InvocationNpcSummary key={npcId} npcId={npcId} inheritStats={Boolean(item.invocation_inherit_stats)} inheritSkills={Boolean(item.invocation_inherit_skills)} skillStats={[String(statA).toUpperCase(), String(statB).toUpperCase()]} skillTitle={item.name} skillModules={invocationModuleGroups.get(npcId) ?? []} />)}
    </article>
  )
}
