import { useEffect, useState, type FormEvent } from "react"
import { createPortal } from "react-dom"
import InitialAstralCoreSelector from "./InitialAstralCoreSelector"
import OriginPerkSelector, { type OriginPerkSelection } from "./OriginPerkSelector"
import "../../styles/CharacterLaboratory.scss"
import "../../styles/CharacterCreateDialog.scss"

interface CharacterCreateDialogProps {
  isCreating: boolean
  error: string | null
  onCancel: () => void
  onCreate: (input: { name: string; initialAstralCoreId: string; originPerkIds: string[]; disadvantagePerkIds: string[] }) => Promise<void>
  ownerId?: string | null
}

export default function CharacterCreateDialog({ isCreating, error, onCancel, onCreate, ownerId = null }: CharacterCreateDialogProps) {
  const [name, setName] = useState("")
  const [initialAstralCoreId, setInitialAstralCoreId] = useState<string | null>(null)
  const [activeChoiceTab, setActiveChoiceTab] = useState<"constellation" | "origen">("constellation")
  const [originSelection, setOriginSelection] = useState<OriginPerkSelection>({ originPerkIds: [], disadvantagePerkIds: [] })

  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isCreating) onCancel()
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener("keydown", handleKeyDown)
    }
  }, [isCreating, onCancel])

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!name.trim() || !initialAstralCoreId || isCreating) return
    void onCreate({ name: name.trim(), initialAstralCoreId, ...originSelection })
  }

  return createPortal(
    <div
      className="character-dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isCreating) onCancel()
      }}
    >
      <section
        className="character-create-dialog character-create-dialog--core"
        role="dialog"
        aria-modal="true"
        aria-labelledby="character-create-title"
      >
        <header className="character-create-dialog-header">
          <div>
            <span className="character-section-eyebrow">Character manager</span>
            <h2 id="character-create-title">Create character</h2>
          </div>
          <button type="button" className="character-dialog-close" onClick={onCancel} disabled={isCreating} aria-label="Close"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3 3 13" /></svg></button>
        </header>

        <form onSubmit={handleSubmit}>
          <label className="character-form-field">
            <span>Name</span>
            <input
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={80}
              required
              placeholder="Character name"
            />
          </label>

          <div className="character-choice-tabs" role="tablist" aria-label="Character starting choices">
            <button type="button" role="tab" aria-selected={activeChoiceTab === "constellation"} className={activeChoiceTab === "constellation" ? "is-active" : ""} onClick={() => setActiveChoiceTab("constellation")}>Constelación <span>Required</span></button>
            <button type="button" role="tab" aria-selected={activeChoiceTab === "origen"} className={activeChoiceTab === "origen" ? "is-active" : ""} onClick={() => setActiveChoiceTab("origen")}>Origen <span>Optional</span></button>
          </div>
          {activeChoiceTab === "constellation" ? (
            <InitialAstralCoreSelector value={initialAstralCoreId} onChange={setInitialAstralCoreId} />
          ) : (
            <OriginPerkSelector value={originSelection} onChange={setOriginSelection} ownerId={ownerId} />
          )}

          {error && <p className="character-create-dialog-error" role="alert">{error}</p>}
          <footer className="character-create-dialog-actions">
            <button type="button" className="character-secondary-action" onClick={onCancel} disabled={isCreating}>Cancel</button>
            <button type="submit" className="character-create-button" disabled={!name.trim() || !initialAstralCoreId || isCreating}>
              {isCreating ? "Creating…" : "Create character"}
            </button>
          </footer>
        </form>
      </section>
    </div>,
    document.body,
  )
}
