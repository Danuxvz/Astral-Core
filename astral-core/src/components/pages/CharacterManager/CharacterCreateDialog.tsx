import { useState, type FormEvent } from "react"
import InitialAstralCoreSelector from "./InitialAstralCoreSelector"
import "../../styles/CharacterLaboratory.scss"

interface CharacterCreateDialogProps {
  isCreating: boolean
  error: string | null
  onCancel: () => void
  onCreate: (input: { name: string; initialAstralCoreId: string }) => Promise<void>
}

export default function CharacterCreateDialog({ isCreating, error, onCancel, onCreate }: CharacterCreateDialogProps) {
  const [name, setName] = useState("")
  const [initialAstralCoreId, setInitialAstralCoreId] = useState<string | null>(null)

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!name.trim() || !initialAstralCoreId || isCreating) return
    void onCreate({ name, initialAstralCoreId })
  }

  return (
    <div className="character-dialog-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !isCreating) onCancel()
    }}>
      <section className="character-create-dialog character-create-dialog--core" role="dialog" aria-modal="true" aria-labelledby="character-create-title">
        <header className="character-create-dialog-header">
          <div>
            <span className="character-section-eyebrow">Character manager</span>
            <h2 id="character-create-title">Create character</h2>
          </div>
          <button type="button" className="character-dialog-close" onClick={onCancel} disabled={isCreating} aria-label="Close">×</button>
        </header>

        <form onSubmit={handleSubmit}>
          <label className="character-form-field">
            <span>Name</span>
            <input autoFocus value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required placeholder="Character name" />
          </label>

          <InitialAstralCoreSelector value={initialAstralCoreId} onChange={setInitialAstralCoreId} />

          {error && <p className="character-create-dialog-error" role="alert">{error}</p>}
          <footer className="character-create-dialog-actions">
            <button type="button" className="character-secondary-action" onClick={onCancel} disabled={isCreating}>Cancel</button>
            <button type="submit" className="character-create-button" disabled={!name.trim() || !initialAstralCoreId || isCreating}>
              {isCreating ? "Creating…" : "Create character"}
            </button>
          </footer>
        </form>
      </section>
    </div>
  )
}
