import { useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { useSession } from "../../../../db/useSession"
import { fetchPublishedCharacterSummaries, type PublishedCharacterSummary } from "../../../../services/CharacterPublishingService"
import PublishedCharacterCard from "../../../ui/PublishedCharacterCard"
import "../../../styles/PublishedCharacters.scss"

export default function CharacterStudioPage() {
  const { session, loading: sessionLoading } = useSession()
  const [characters, setCharacters] = useState<PublishedCharacterSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (sessionLoading) return
    if (!session?.user.id) { setCharacters([]); setLoading(false); return }
    let cancelled = false
    setLoading(true); setError(null)
    void fetchPublishedCharacterSummaries("character", session.user.id).then((rows) => {
      if (!cancelled) setCharacters(rows)
    }).catch((reason) => {
      console.error("Could not load published characters", reason)
      if (!cancelled) setError("Published characters could not be loaded. Check the character studio migration and permissions.")
    }).finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [sessionLoading, session?.user.id])

  return (
    <main className="catalog-page published-character-page">
      <header className="catalog-header published-character-page-header">
        <div><span className="published-character-eyebrow">Creator Studio</span><h1 className="catalog-title">Characters</h1><p className="catalog-subtitle">Your published characters and NPC tools.</p></div>
        <Link className="published-character-primary-action" to="/studio/npc">NPC Studio <span aria-hidden="true">＋</span></Link>
      </header>
      {!sessionLoading && !session && <p className="published-character-message">Sign in to manage your published characters and NPCs.</p>}
      {loading && <p className="published-character-message">Loading published characters…</p>}
      {error && <p className="published-character-error" role="alert">{error}</p>}
      {!loading && !error && session && characters.length === 0 && <div className="published-character-empty"><h2>No published characters yet</h2><p>Characters marked Public in Character Manager will appear here.</p><Link to="/characters">Open Character Manager</Link></div>}
      <section className="published-character-grid" aria-label="Published characters">{characters.map((character) => <PublishedCharacterCard key={character.id} character={character} />)}</section>
    </main>
  )
}
