import { useEffect, useState } from "react"
import { fetchJobById, fetchJobs } from "../../../services/JobService"
import { JOB_EFFECT_PRESETS } from "../../../types/core/Job"
import type { Job } from "../../../types/Types"
import { useCharacterStore } from "../../../manager/CharacterStore"
import { getCharacterSlotStats } from "../../../manager/CharacterSlotStats"
import "../../styles/CharacterJobsSlotCount.scss"
import "../../styles/CharacterJobsEffect.scss"
import RichText from "../../ui/RichText"
import { FormInput } from "../../ui/FormControls"
import CharacterJobPickerModal from "./CharacterJobPickerModal"

export default function CharacterJobsEditor() {
  const data = useCharacterStore((state) => state.data)
  const addJob = useCharacterStore((state) => state.addJob)
  const updateJob = useCharacterStore((state) => state.updateJob)
  const removeJob = useCharacterStore((state) => state.removeJob)

  const [catalogJobs, setCatalogJobs] = useState<Job[]>([])
  const [catalogJobsLoading, setCatalogJobsLoading] = useState(true)
  const [catalogJobsError, setCatalogJobsError] = useState<string | null>(null)
  const [jobPickerTargetId, setJobPickerTargetId] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setCatalogJobsLoading(true)
    setCatalogJobsError(null)

    fetchJobs()
      .then((jobs) => {
        if (!cancelled) setCatalogJobs(jobs)
      })
      .catch((error) => {
        console.error("Failed to load jobs for character sheet", error)
        if (!cancelled) setCatalogJobsError("Could not load the Jobs catalog. Please try again.")
      })
      .finally(() => {
        if (!cancelled) setCatalogJobsLoading(false)
      })

    return () => { cancelled = true }
  }, [])

  const assignedJobIds = [...new Set((data?.jobs ?? []).map((job) => job.job_id).filter((id): id is string => Boolean(id)))].join("|")
  useEffect(() => {
    let cancelled = false
    const assignedIds = assignedJobIds ? assignedJobIds.split("|") : []
    const missingIds = assignedIds.filter((id) => !catalogJobs.some((job) => job.id === id))
    if (missingIds.length === 0) return

    Promise.all(missingIds.map((id) => fetchJobById(id)))
      .then((jobs) => {
        if (cancelled) return
        const available = jobs.filter((job): job is Job => Boolean(job))
        if (available.length) {
          setCatalogJobs((current) => [...current, ...available.filter((job) => !current.some((entry) => entry.id === job.id))])
        }
      })
      .catch((error) => console.error("Failed to resolve already assigned hidden jobs", error))

    return () => { cancelled = true }
  }, [assignedJobIds, catalogJobs])

  if (!data) return null

  const slots = getCharacterSlotStats(data)

  const handleAddJob = () => {
    void addJob({
      character_id: data.character.id,
      job_id: null,
      title: "",
      effect: "",
      custom_effect: false,
      reputation: 100,
    })
  }

  const handleSelectCatalogJob = (job: Job) => {
    if (!jobPickerTargetId) return
    void updateJob(jobPickerTargetId, {
      job_id: job.id,
      title: job.name,
      effect: "",
      custom_effect: false,
    })
    setCatalogJobs((current) => current.some((entry) => entry.id === job.id)
      ? current.map((entry) => entry.id === job.id ? job : entry)
      : [...current, job])
    setJobPickerTargetId(null)
  }

  return (
    <>
      <section className="character-stats-editor-section character-jobs-section">
        <header className="character-jobs-heading">
          <div><h3>Jobs</h3></div>
          <div className="character-jobs-heading-actions">
            <span className="character-jobs-slot-count" aria-label={`${slots.jobsUsed} of ${slots.jobsAvailable} job slots used`}>
              {slots.jobsUsed}/{slots.jobsAvailable} slots
            </span>
            <button type="button" className="character-jobs-add-button" onClick={handleAddJob}>
              <span aria-hidden="true">＋</span> Add job
            </button>
          </div>
        </header>

        {data.jobs.length === 0 ? (
          <p className="character-jobs-empty">No jobs added.</p>
        ) : (
          <div className="character-jobs-list">
            {data.jobs.map((job) => {
              const selectedCatalogJob = catalogJobs.find((catalogJob) => catalogJob.id === job.job_id)
              const displayTitle = selectedCatalogJob?.name || job.title || "No job selected"
              const hasCatalogJob = Boolean(selectedCatalogJob || job.job_id)
              const catalogEffect = selectedCatalogJob?.effects ?? ""
              const savedOverride = job.custom_effect && job.effect.trim() ? job.effect : ""
              const displayedEffect = savedOverride || catalogEffect || job.effect
              const effectOptions = [...new Set([
                ...(catalogEffect ? [catalogEffect] : []),
                ...JOB_EFFECT_PRESETS,
                ...(savedOverride && !JOB_EFFECT_PRESETS.includes(savedOverride as typeof JOB_EFFECT_PRESETS[number]) && savedOverride !== catalogEffect ? [savedOverride] : []),
              ])]

              return (
                <article className="character-job-row" key={job.id}>
                  <div className="character-job-fields">
                    <div className="character-job-catalog-field">
                      <div className="character-job-title-row">
                        <div className="character-job-catalog-selection">
                          <strong>{displayTitle}</strong>
                          {selectedCatalogJob?.expert && <span className="character-job-expert-tag">Expert</span>}
                        </div>
                        {job.source_perk_id ? (
                          <span className="character-job-expert-tag">perk</span>
                        ) : !hasCatalogJob ? (
                          <button
                            type="button"
                            className="character-job-picker-trigger"
                            onClick={() => setJobPickerTargetId(job.id)}
                          >
                            Select job
                          </button>
                        ) : null}
                      </div>

                      {selectedCatalogJob?.description && (
                        <div className="character-job-catalog-description">
                          <RichText text={selectedCatalogJob.description} />
                        </div>
                      )}

                      {selectedCatalogJob && catalogEffect && (
                        <div className="character-job-effect-control">
                          <label className="character-job-effect-label" htmlFor={`character-job-effect-${job.id}`}>
                            Effect for this character
                          </label>
                          <select
                            id={`character-job-effect-${job.id}`}
                            className="character-job-effect-select"
                            value={displayedEffect}
                            onChange={(event) => {
                              const selectedEffect = event.target.value
                              void updateJob(job.id, {
                                effect: selectedEffect === catalogEffect ? "" : selectedEffect,
                                custom_effect: selectedEffect !== catalogEffect,
                              })
                            }}
                          >
                            <option value={catalogEffect}>Catalog default</option>
                            {effectOptions.filter((effect) => effect !== catalogEffect).map((effect) => (
                              <option key={effect} value={effect}>{effect}</option>
                            ))}
                          </select>
                          <div className="character-job-selected-effect">
                            <RichText text={displayedEffect} />
                          </div>
                        </div>
                      )}

                      {selectedCatalogJob?.expert && selectedCatalogJob.expert_effect && (
                        <div className="character-job-catalog-effects character-job-expert-effect">
                          <strong>Expert effect</strong>
                          <RichText text={selectedCatalogJob.expert_effect} />
                        </div>
                      )}
                      {!selectedCatalogJob && !job.job_id && job.effect && (
                        <div className="character-job-selected-effect"><RichText text={job.effect} /></div>
                      )}
                      {!selectedCatalogJob && job.title && !job.job_id && (
                        <small className="character-job-legacy-title">Previously entered job. Choose a catalog entry to link it.</small>
                      )}
                    </div>
                  </div>

                  <label className="character-job-reputation">
                    <span>Reputation</span>
                    <FormInput
                      type="number"
                      inputMode="numeric"
                      step={1}
                      aria-label={`Reputation for ${displayTitle}`}
                      value={Number.isFinite(job.reputation) ? job.reputation : 100}
                      onChange={(event) => { void updateJob(job.id, { reputation: Number(event.target.value) }) }}
                    />
                  </label>

                  {!job.source_perk_id && (
                    <button
                      type="button"
                      className="character-job-remove-button"
                      aria-label={`Remove ${displayTitle}`}
                      title="Remove job"
                      onClick={() => { void removeJob(job.id) }}
                    >
                      ×
                    </button>
                  )}
                </article>
              )
            })}
          </div>
        )}
      </section>

      {jobPickerTargetId && (
        <CharacterJobPickerModal
          jobs={catalogJobs}
          selectedJobIds={data.jobs
            .filter((entry) => entry.id !== jobPickerTargetId && Boolean(entry.job_id))
            .map((entry) => entry.job_id as string)}
          loading={catalogJobsLoading}
          error={catalogJobsError}
          onPick={handleSelectCatalogJob}
          onClose={() => setJobPickerTargetId(null)}
        />
      )}
    </>
  )
}
