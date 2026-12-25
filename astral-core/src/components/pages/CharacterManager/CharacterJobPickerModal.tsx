import { useEffect, useMemo, useState } from "react"
import { createPortal } from "react-dom"
import type { Job } from "../../../types/Types"
import SearchBar from "../../ui/SearchBar"
import RichText from "../../ui/RichText"
import "../../styles/ItemSkillPickerModal.scss"

interface CharacterJobPickerModalProps {
  jobs: Job[]
  selectedJobIds: string[]
  loading: boolean
  error: string | null
  onPick: (job: Job) => void
  onClose: () => void
}

export default function CharacterJobPickerModal({
  jobs,
  selectedJobIds,
  loading,
  error,
  onPick,
  onClose,
}: CharacterJobPickerModalProps) {
  const [search, setSearch] = useState("")

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose()
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [onClose])

  const visibleJobs = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()
    if (!query) return jobs
    return jobs.filter((job) =>
      job.name.toLocaleLowerCase().includes(query) ||
      (job.description ?? "").toLocaleLowerCase().includes(query) ||
      (job.effects ?? "").toLocaleLowerCase().includes(query)
    )
  }, [jobs, search])

  return createPortal(
    <div
      className="item-skill-picker-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        className="item-skill-picker-modal character-job-picker-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="character-job-picker-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="item-skill-picker-header">
          <div>
            <h3 id="character-job-picker-title">Select a job</h3>
            <p>Choose an available job from the Jobs catalog.</p>
          </div>
          <button type="button" className="item-skill-picker-close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>

        <div className="item-skill-picker-toolbar">
          <SearchBar value={search} onChange={setSearch} placeholder="Search jobs…" />
        </div>

        <div className="item-skill-picker-list">
          {loading ? (
            <div className="item-skill-picker-state">Loading jobs…</div>
          ) : error ? (
            <div className="item-skill-picker-state is-error">{error}</div>
          ) : visibleJobs.length === 0 ? (
            <div className="item-skill-picker-state">No jobs match this search.</div>
          ) : (
            visibleJobs.map((job) => {
              const alreadySelected = selectedJobIds.includes(job.id)
              return (
                <button
                  key={job.id}
                  type="button"
                  className={`item-skill-picker-row character-job-picker-row${alreadySelected ? " is-selected" : ""}`}
                  disabled={alreadySelected}
                  aria-disabled={alreadySelected}
                  title={alreadySelected ? "This job is already on the character" : job.name}
                  onClick={() => onPick(job)}
                >
                <span className="item-skill-picker-row-main">
                  <strong>{job.name}</strong>
                  <span>{job.expert ? "Expert" : "Standard"}</span>
                </span>
                {job.description && (
                  <span className="item-skill-picker-row-description">
                    <RichText text={job.description} />
                  </span>
                )}
                {job.effects && (
                  <span className="character-job-picker-effects">
                    <strong>Effects:</strong> <RichText text={job.effects} />
                  </span>
                )}
                {alreadySelected && <span className="item-skill-picker-check">Added</span>}
              </button>
              )
            })
          )}
        </div>

        <footer className="item-skill-picker-footer">
          <span>{loading ? "" : `${visibleJobs.length} jobs`}</span>
          <button type="button" className="item-skill-picker-done" onClick={onClose}>Close</button>
        </footer>
      </section>
    </div>,
    document.body,
  )
}
