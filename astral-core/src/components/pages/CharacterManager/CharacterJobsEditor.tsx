import { useEffect, useState } from "react"
import { fetchJobs } from "../../../services/JobService"
import type { Job } from "../../../types/Types"
import { useCharacterStore } from "../../../manager/CharacterStore"
import RichText from "../../ui/RichText"
import { FormInput, FormSelect, FormTextarea } from "../../ui/FormControls"
import CharacterJobPickerModal from "./CharacterJobPickerModal"

// Kept in sync with the original character manager's job-effect choices.
const JOB_EFFECTS = [
  "Tras tirar tus stats, puedes reemplazar una de ellas por un 5.",
  "Tus tiradas pares por debajo de 6 se consideran críticos.",
  "Ganas un +3 a las secundarias de tu oficio.",
  "En cualquier momento durante el combate, puedes gastar +1 PE para usar una secundaria relacionada con tu oficio como una acción gratuita.",
  "Al fallar una tirada enfrentada de tu oficio, puedes gastar 2 PE para convertir el fallo en un acierto.",
  "Ignoras cualquier desventaja circunstancial que afecte tus tiradas del oficio.",
] as const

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

  if (!data) return null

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
    void updateJob(jobPickerTargetId, { job_id: job.id, title: job.name })
    setJobPickerTargetId(null)
  }

  return (
    <>
      <section className="character-stats-editor-section character-jobs-section">
        <header className="character-jobs-heading">
          <div>
            <h3>Jobs</h3>
            <p>{""}</p>
          </div>
          <button type="button" className="character-jobs-add-button" onClick={handleAddJob}>
            <span aria-hidden="true">＋</span> Add job
          </button>
        </header>

        {data.jobs.length === 0 ? (
          <p className="character-jobs-empty">No jobs added.</p>
        ) : (
          <div className="character-jobs-list">
            {data.jobs.map((job) => {
              const selectedCatalogJob = catalogJobs.find((catalogJob) => catalogJob.id === job.job_id)
              const isCustomEffect = Boolean(job.custom_effect) || (
                Boolean(job.effect) && !JOB_EFFECTS.includes(job.effect as (typeof JOB_EFFECTS)[number])
              )
              const selectedEffect = isCustomEffect ? "custom" : (job.effect ?? "")

              return (
                <article className="character-job-row" key={job.id}>
                  <div className="character-job-fields">
                    <div className="character-job-catalog-field">
                      <div className="character-job-catalog-selection">
                        <strong>{selectedCatalogJob?.name || job.title || "No job selected"}</strong>
                        {selectedCatalogJob?.expert && <span className="character-job-expert-tag">Expert</span>}
                      </div>
                      <button
                        type="button"
                        className="character-job-picker-trigger"
                        onClick={() => setJobPickerTargetId(job.id)}
                      >
                        {selectedCatalogJob || job.job_id ? "Change job" : "Select from catalog"}
                      </button>
                      {selectedCatalogJob?.description && (
                        <div className="character-job-catalog-description">
                          <RichText text={selectedCatalogJob.description} />
                        </div>
                      )}
                      {selectedCatalogJob?.effects && (
                        <div className="character-job-catalog-effects">
                          <strong>Catalog effect</strong>
                          <RichText text={selectedCatalogJob.effects} />
                        </div>
                      )}
                      {!selectedCatalogJob && job.title && (
                        <small className="character-job-legacy-title">Previously entered job. Choose a catalog entry to link it.</small>
                      )}
                    </div>

                    <div className="character-job-effect-fields">
                      <label className="character-job-effect-label">Additional effect</label>
                      <FormSelect
                        aria-label="Additional job effect"
                        value={selectedEffect}
                        onChange={(event) => {
                          const value = event.target.value
                          if (value === "custom") {
                            void updateJob(job.id, {
                              custom_effect: true,
                              effect: isCustomEffect ? (job.effect ?? "") : "",
                            })
                          } else {
                            void updateJob(job.id, { custom_effect: false, effect: value })
                          }
                        }}
                      >
                        <option value="">Select an effect</option>
                        {JOB_EFFECTS.map((effect) => <option key={effect} value={effect}>{effect}</option>)}
                        <option value="custom">Write your own effect</option>
                      </FormSelect>
                      {isCustomEffect && (
                        <FormTextarea
                          className="character-job-custom-effect"
                          aria-label="Custom job effect"
                          placeholder="Write your own effect"
                          rows={2}
                          value={job.effect ?? ""}
                          onChange={(event) => { void updateJob(job.id, { effect: event.target.value, custom_effect: true }) }}
                        />
                      )}
                    </div>
                  </div>

                  <label className="character-job-reputation">
                    <span>Reputation</span>
                    <FormInput
                      type="number"
                      inputMode="numeric"
                      step={1}
                      aria-label={`Reputation for ${selectedCatalogJob?.name || job.title || "job"}`}
                      value={Number.isFinite(job.reputation) ? job.reputation : 100}
                      onChange={(event) => { void updateJob(job.id, { reputation: Number(event.target.value) }) }}
                    />
                  </label>

                  <button
                    type="button"
                    className="character-job-remove-button"
                    aria-label={`Remove ${selectedCatalogJob?.name || job.title || "job"}`}
                    title="Remove job"
                    onClick={() => { void removeJob(job.id) }}
                  >
                    ×
                  </button>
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
