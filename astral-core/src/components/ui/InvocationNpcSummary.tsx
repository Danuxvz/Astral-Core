import { useEffect, useState } from "react"
import { fetchPublishedInvocationNpc, type PublishedCharacterSummary } from "../../services/CharacterPublishingService"

interface InvocationNpcSummaryProps {
  npcId: string
  inheritStats?: boolean
  inheritSkills?: boolean
  skillStats?: string[]
  skillModules?: string[]
}

export default function InvocationNpcSummary({ npcId, inheritStats = false, inheritSkills = false, skillStats = [], skillModules = [] }: InvocationNpcSummaryProps) {
  const [npc, setNpc] = useState<PublishedCharacterSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  useEffect(() => {
    let cancelled = false
    setNpc(null)
    setLoading(true)
    setError(false)
    void fetchPublishedInvocationNpc(npcId).then((result) => {
      if (!cancelled) { setNpc(result); setError(!result) }
    }).catch((reason) => {
      console.error("Could not load linked Invocation NPC", reason)
      if (!cancelled) setError(true)
    }).finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [npcId])

  if (loading) return <div className="invocation-npc-summary is-loading">Loading invocation…</div>
  if (error || !npc) return <div className="invocation-npc-summary is-unavailable">Invocation NPC could not be loaded.</div>

  const moduleSkill = skillModules.filter(Boolean)
  // Every invocation has a generated skill made from the modules in its containing skill.
  // Inheritance replaces the NPC's configured skill list with that generated skill.
  const invocationSkill = moduleSkill.length ? `Invocation: ${moduleSkill.join(" · ")}` : "Invocation"
  const shownSkills = inheritSkills ? [invocationSkill] : [...npc.skills, invocationSkill]

  return (
    <section className="invocation-npc-summary">
      <header className="invocation-npc-summary-header">
        {npc.image_url && <img src={npc.image_url} alt="" loading="lazy" />}
        <div><span>Invocation</span><h3>{npc.name}</h3>{npc.description && <p>{npc.description}</p>}</div>
      </header>
      <div className="invocation-npc-summary-stats">
        {inheritStats ? (
          <div className="invocation-inherited-value"><strong>Inherited stats</strong><span>{skillStats.join(" + ") || "Containing skill stats"}</span></div>
        ) : (["MIG", "DEX", "WLP", "INT", "STL"] as const).map((stat) => {
          const key = `${stat.toLowerCase()}_dice` as keyof typeof npc.primary
          return <div key={stat}><strong>d{npc.primary[key]}</strong><span>{stat}</span></div>
        })}
      </div>
      {npc.secondary.length > 0 && <div className="invocation-npc-secondary">{npc.secondary.map((stat) => <span key={stat.id}><strong>{stat.value}</strong> {stat.label}</span>)}</div>}
      {shownSkills.length > 0 && <div className="invocation-npc-detail-row"><strong>Skills</strong><span>{shownSkills.join(" · ")}</span></div>}
      {npc.perks.length > 0 && <div className="invocation-npc-detail-row"><strong>Perks</strong><span>{npc.perks.join(" · ")}</span></div>}
      {npc.equipment.length > 0 && <div className="invocation-npc-detail-row"><strong>Equipped</strong><span>{npc.equipment.join(" · ")}</span></div>}
    </section>
  )
}
