import { useEffect, useMemo, useState } from "react"
import { createPortal } from "react-dom"
import type { Job } from "../../../types/Types"
import { fetchJobById } from "../../../services/JobService"
import SearchBar from "../../ui/SearchBar"
import RichText from "../../ui/RichText"
import JobEditor from "../Studio/jobs/JobEditor"
import "../../styles/ItemSkillPickerModal.scss"
import "../../styles/CharacterJobsLayout.scss"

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
  const [creatorOpen, setCreatorOpen] = useState(false)
  const [creatorError, setCreatorError] = useState<string | null>(null)
  const [isResolvingCreatedJob, setIsResolvingCreatedJob] = useState(false)

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (creatorOpen) setCreatorOpen(false)
        else onClose()
      }
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [creatorOpen, onClose])

  const visibleJobs = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()
    if (!query) return jobs
    return jobs.filter((job) =>
      job.name.toLocaleLowerCase().includes(query) ||
      (job.description ?? "").toLocaleLowerCase().includes(query) ||
      (job.effects ?? "").toLocaleLowerCase().includes(query) ||
      (job.expert_effect ?? "").toLocaleLowerCase().includes(query)
    )
  }, [jobs, search])

  const handleCreatedJob = async (jobId: string) => {
    setIsResolvingCreatedJob(true)
    setCreatorError(null)
    try {
      const job = await fetchJobById(jobId)
      if (!job) throw new Error("The job was saved but could not be reloaded.")
      setCreatorOpen(false)
      onPick(job)
    } catch (saveError) {
      console.error("Could not load newly created job", saveError)
      setCreatorError(saveError instanceof Error ? saveError.message : "Could not load the new job.")
    } finally {
      setIsResolvingCreatedJob(false)
    }
  }

  return createPortal(
    <div
      className="item-skill-picker-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !creatorOpen) onClose()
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
          <button type="button" className="item-skill-picker-close" onClick={onClose} aria-label="Close">×</button>
        </header>

        <div className="character-job-picker-create-row">
          <button type="button" className="character-job-picker-create-button" onClick={() => {
            setCreatorError(null)
            setCreatorOpen(true)
          }}>
            <span aria-hidden="true">＋</span> New job
          </button>
        </div>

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
                    <span className="item-skill-picker-row-description"><RichText text={job.description} /></span>
                  )}
                  {job.effects && (
                    <span className="character-job-picker-effects"><strong>Effect:</strong> <RichText text={job.effects} /></span>
                  )}
                  {job.expert && job.expert_effect && (
                    <span className="character-job-picker-effects"><strong>Expert effect:</strong> <RichText text={job.expert_effect} /></span>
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

      {creatorOpen && createPortal(
        <div className="character-job-creator-backdrop" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !isResolvingCreatedJob) setCreatorOpen(false)
        }}>
          <section className="character-job-creator-modal" role="dialog" aria-modal="true" aria-labelledby="character-job-creator-title">
            <header className="character-job-creator-header">
              <div><span className="character-section-eyebrow">Job catalog</span><h3 id="character-job-creator-title">Create a job</h3></div>
              <button type="button" onClick={() => setCreatorOpen(false)} disabled={isResolvingCreatedJob} aria-label="Close job creator">×</button>
            </header>
            {creatorError && <p className="character-job-creator-error" role="alert">{creatorError}</p>}
            <JobEditor
              embedded
              originId={null}
              onSaved={(id) => { void handleCreatedJob(id) }}
              onDeleted={() => undefined}
              onDraftSave={() => undefined}
              onDraftClear={() => undefined}
            />
          </section>
        </div>,
        document.body,
      )}
    </div>,
    document.body,
  )
}
