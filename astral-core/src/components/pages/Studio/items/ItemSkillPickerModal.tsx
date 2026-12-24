import { useEffect, useMemo, useState } from "react"
import { createPortal } from "react-dom"
import type { SkillWithModules, SkillDraftPayload } from "../../../../types/Types"
import { fetchAllSkillsFull } from "../../../../services/SkillService"
import { saveDraft, clearDraftForOrigin } from "../../../../services/DraftService"
import SearchBar from "../../../ui/SearchBar"
import RichText from "../../../ui/RichText"
import SkillEditor from "../skills/SkillEditor"
import "../../../styles/ItemSkillPickerModal.scss"

interface ItemSkillPickerModalProps {
  selectedIds: string[]
  userId: string
  onChange: (ids: string[]) => void
  onSkillCreated: (skill: SkillWithModules) => void
  onClose: () => void
}

export default function ItemSkillPickerModal({
  selectedIds,
  userId,
  onChange,
  onSkillCreated,
  onClose,
}: ItemSkillPickerModalProps) {
  const [skills, setSkills] = useState<SkillWithModules[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState("")
  const [creating, setCreating] = useState(false)

  const refreshSkills = async (): Promise<SkillWithModules[]> => {
    setLoading(true)
    setError(null)
    try {
      const loadedSkills = await fetchAllSkillsFull()
      setSkills(loadedSkills)
      return loadedSkills
    } catch (err) {
      console.error("Failed to load published skills", err)
      setError("Could not load published skills.")
      return []
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void refreshSkills()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (creating) setCreating(false)
        else onClose()
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [creating, onClose])

  const visibleSkills = useMemo(() => {
    const query = search.trim().toLowerCase()
    if (!query) return skills
    return skills.filter((skill) =>
      skill.name.toLowerCase().includes(query) ||
      skill.description.toLowerCase().includes(query)
    )
  }, [skills, search])

  const toggleSkill = (id: string) => {
    onChange(
      selectedIds.includes(id)
        ? selectedIds.filter((selectedId) => selectedId !== id)
        : [...selectedIds, id]
    )
  }

  const handleDraftSave = async (payload: SkillDraftPayload, originId: string | null) => {
    await saveDraft("skill", userId, originId, payload)
  }

  const handleDraftClear = async (originId: string | null) => {
    await clearDraftForOrigin("skill", userId, originId)
  }

  return createPortal(
    <div className="item-skill-picker-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <div className={`item-skill-picker-modal${creating ? " is-creating" : ""}`} onMouseDown={(event) => event.stopPropagation()}>
        {creating ? (
          <>
            <header className="item-skill-picker-header">
              <div>
                <h3>Create a skill</h3>
                <p>Build and publish a skill, then link it to this item.</p>
              </div>
              <button type="button" className="item-skill-picker-close" onClick={() => setCreating(false)} aria-label="Back to skill search">
                ×
              </button>
            </header>
            <div className="item-skill-create-scroll">
              <SkillEditor
                originId={null}
                onSaved={async (id) => {
                  const refreshedSkills = await refreshSkills()
                  const createdSkill = refreshedSkills.find((skill) => skill.id === id)
                  if (createdSkill) onSkillCreated(createdSkill)
                  onChange(selectedIds.includes(id) ? selectedIds : [...selectedIds, id])
                  setCreating(false)
                }}
                onDraftSave={handleDraftSave}
                onDraftClear={handleDraftClear}
              />
            </div>
          </>
        ) : (
          <>
            <header className="item-skill-picker-header">
              <div>
                <h3>Published skills</h3>
                <p>Select one or more skills to attach as active effects.</p>
              </div>
              <button type="button" className="item-skill-picker-close" onClick={onClose} aria-label="Close">
                ×
              </button>
            </header>

            <div className="item-skill-picker-toolbar">
              <SearchBar value={search} onChange={setSearch} placeholder="Search published skills…" />
              <button type="button" className="item-skill-picker-create" onClick={() => setCreating(true)}>
                + New skill
              </button>
            </div>

            <div className="item-skill-picker-list">
              {loading ? (
                <div className="item-skill-picker-state">Loading published skills…</div>
              ) : error ? (
                <div className="item-skill-picker-state is-error">{error}</div>
              ) : visibleSkills.length === 0 ? (
                <div className="item-skill-picker-state">No published skills match this search.</div>
              ) : (
                visibleSkills.map((skill) => {
                  const selected = selectedIds.includes(skill.id)
                  return (
                    <button
                      key={skill.id}
                      type="button"
                      className={`item-skill-picker-row${selected ? " is-selected" : ""}`}
                      onClick={() => toggleSkill(skill.id)}
                      aria-pressed={selected}
                    >
                      <span className="item-skill-picker-row-main">
                        <strong>{skill.name}</strong>
                        <span>{skill.spCost} SP · {skill.stat_a.toUpperCase()} + {skill.stat_b.toUpperCase()}</span>
                      </span>
                      {skill.description && (
                        <span className="item-skill-picker-row-description">
                          <RichText text={skill.description} />
                        </span>
                      )}
                      <span className="item-skill-picker-check">{selected ? "✓" : "+"}</span>
                    </button>
                  )
                })
              )}
            </div>

            <footer className="item-skill-picker-footer">
              <span>{selectedIds.length} selected</span>
              <button type="button" className="item-skill-picker-done" onClick={onClose}>Done</button>
            </footer>
          </>
        )}
      </div>
    </div>,
    document.body
  )
}
