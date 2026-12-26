import { useMemo, useState } from "react"
import { createPortal } from "react-dom"
import type { SkillRestrictionDef, SkillWithModules } from "../../../types/Types"
import SkillCard from "../Catalog/skills/SkillCard"
import SkillDetailView from "../Catalog/skills/SkillDetailView"
import SearchBar from "../../ui/SearchBar"
import type { CharacterSkillTemplateRequirements } from "./CharacterSkills"
import "../../styles/CharacterSkills.scss"

interface CharacterSkillTemplateModalProps {
  skills: SkillWithModules[]
  restrictionDefinitions?: SkillRestrictionDef[]
  getRequirements: (skill: SkillWithModules) => CharacterSkillTemplateRequirements
  onUse: (skill: SkillWithModules) => void
  onAcquireAndUse: (skill: SkillWithModules) => Promise<void>
  onClose: () => void
}

export default function CharacterSkillTemplateModal({
  skills,
  restrictionDefinitions = [],
  getRequirements,
  onUse,
  onAcquireAndUse,
  onClose,
}: CharacterSkillTemplateModalProps) {
  const [search, setSearch] = useState("")
  const [selectedId, setSelectedId] = useState<string | null>(skills[0]?.id ?? null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const visible = useMemo(() => {
    const query = search.trim().toLowerCase()
    return skills.filter((skill) => !query || skill.name.toLowerCase().includes(query) || skill.description.toLowerCase().includes(query))
  }, [skills, search])
  const selected = skills.find((skill) => skill.id === selectedId) ?? visible[0] ?? null
  const requirements = selected ? getRequirements(selected) : null
  const missingCount = requirements ? requirements.missingModules.length + requirements.missingRestrictions.length : 0

  const useSelected = async () => {
    if (!selected || !requirements || busy) return
    setError(null)
    if (missingCount === 0) {
      onUse(selected)
      return
    }
    if (!requirements.canAcquire) {
      setError(requirements.blockingReasons[0] ?? "The missing requirements cannot be acquired yet.")
      return
    }
    setBusy(true)
    try {
      await onAcquireAndUse(selected)
    } catch (acquireError) {
      setError(acquireError instanceof Error ? acquireError.message : "The template requirements could not be acquired.")
    } finally {
      setBusy(false)
    }
  }

  const dialog = (
    <div className="character-skill-template-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose() }}>
      <section className="character-skill-template-modal" role="dialog" aria-modal="true" aria-labelledby="character-skill-template-title">
        <header className="character-skill-template-header">
          <div><span className="character-section-eyebrow">Skill compendium</span><h2 id="character-skill-template-title">Choose a skill template</h2></div>
          <button type="button" className="character-skill-modal-close" onClick={onClose} disabled={busy} aria-label="Close">×</button>
        </header>
        <div className="character-skill-template-layout">
          <aside className="character-skill-template-list-panel">
            <SearchBar value={search} onChange={setSearch} placeholder="Search skills…" />
            <div className="character-skill-template-list">
              {visible.length === 0 ? <p className="character-skills-empty">No matching skills found.</p> : visible.map((skill) => (
                <div className={`character-skill-template-list-item${selected?.id === skill.id ? " is-selected" : ""}`} key={skill.id}>
                  <SkillCard item={skill} selected={selected?.id === skill.id} onClick={() => setSelectedId(skill.id)} />
                </div>
              ))}
            </div>
          </aside>
          <main className="character-skill-template-preview-panel">
            {selected && requirements ? (
              <>
                <SkillDetailView item={selected} restrictionDefinitions={restrictionDefinitions} />
                <section className="character-skill-template-requirements">
                  <h3>Requirements to copy</h3>
                  <div className="character-skill-template-costs">
                    <span>Skill cost <strong>{requirements.skillSPCost} SP</strong></span>
                    <span>Missing modules <strong>{requirements.missingModules.length}</strong></span>
                    <span>Missing restriction perks <strong>{requirements.missingRestrictions.length}</strong></span>
                    {missingCount > 0 && <span>Purchase total <strong>{requirements.totalCGCost} CG</strong></span>}
                  </div>
                  {requirements.missingModules.length > 0 && (
                    <div className="character-skill-template-missing-group">
                      <h4>Modules not in Self Core</h4>
                      {requirements.missingModules.map((entry) => (
                        <div className="character-skill-template-missing-row" key={entry.module.id}>
                          <span>{entry.module.name} · Tier {entry.module.tier}</span>
                          <strong>{entry.cost === null ? "Unavailable" : `${entry.cost} CG`}</strong>
                        </div>
                      ))}
                    </div>
                  )}
                  {requirements.missingRestrictions.length > 0 && (
                    <div className="character-skill-template-missing-group">
                      <h4>Restriction perks not in Self Core</h4>
                      {requirements.missingRestrictions.map((entry) => (
                        <div className={`character-skill-template-missing-row${entry.perk ? "" : " is-unavailable"}`} key={entry.restrictionId}>
                          <span>{entry.name}</span>
                          <strong>{entry.perk ? `${entry.levelCost} level${entry.levelCost === 1 ? "" : "s"} · ${entry.catalogName}` : "Cannot be acquired automatically"}</strong>
                        </div>
                      ))}
                    </div>
                  )}
                  {missingCount === 0 && <p className="character-skill-template-ready">All modules and restrictions are already in this character's Self Core.</p>}
                  {!requirements.canAcquire && requirements.blockingReasons.map((reason) => <p className="character-skill-template-warning" key={reason}>{reason}</p>)}
                </section>
              </>
            ) : <p className="character-skills-empty">Select a skill to preview its modules and requirements.</p>}
          </main>
        </div>
        <footer className="character-skill-template-footer">
          {error && <p className="character-skill-template-error" role="alert">{error}</p>}
          <button type="button" className="character-skill-cancel-button" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className="character-skill-template-use-button" onClick={() => { void useSelected() }} disabled={!selected || busy || Boolean(requirements && missingCount > 0 && !requirements.canAcquire)}>
            {busy ? "Purchasing requirements…" : missingCount > 0 ? `Purchase requirements · ${requirements?.totalCGCost ?? 0} CG` : "Use this template"}
          </button>
        </footer>
      </section>
    </div>
  )

  return createPortal(dialog, document.body)
}
