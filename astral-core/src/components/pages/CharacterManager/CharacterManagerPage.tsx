import { useCallback, useEffect, useState } from "react"
import { useSession } from "../../../db/useSession"
import { runSync } from "../../../db/sync/SyncManager"
import { useCharacterStore } from "../../../manager/CharacterStore"
import { useCharacterManagerStore } from "../../../manager/CharacterManagerStore"
import CharacterOverview from "./CharacterOverview"
import CharacterSidebar from "./CharacterSidebar"
import CharacterSectionNav from "./CharacterSectionNav"
import CharacterSectionContent from "./CharacterSectionContent"
import CharacterCreateDialog from "./CharacterCreateDialog"
import { createCharacterRecord } from "../../../manager/createCharacter"
import type { CharacterSection } from "./types"
import "../../styles/CharacterManager.scss"

export default function CharacterManagerPage() {
  const { session, loading: sessionLoading } = useSession()
  const characters = useCharacterManagerStore((state) => state.characters)
  const selectedCharacterId = useCharacterManagerStore((state) => state.selectedCharacterId)
  const isLoadingCharacters = useCharacterManagerStore((state) => state.isLoading)
  const characterError = useCharacterManagerStore((state) => state.error)
  const loadCharacters = useCharacterManagerStore((state) => state.loadCharacters)
  const selectCharacter = useCharacterManagerStore((state) => state.selectCharacter)
  const clearCharacterList = useCharacterManagerStore((state) => state.clear)
  const loadCharacter = useCharacterStore((state) => state.loadCharacter)
  const clearCharacter = useCharacterStore((state) => state.clearCharacter)
  const isLoadingCharacter = useCharacterStore((state) => state.isLoading)
  const characterLoadError = useCharacterStore((state) => state.error)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [activeSection, setActiveSection] = useState<CharacterSection>("summary")
  const [syncError, setSyncError] = useState<string | null>(null)
  const [createDialogOpen, setCreateDialogOpen] = useState(false)
  const [isCreatingCharacter, setIsCreatingCharacter] = useState(false)
  const [createCharacterError, setCreateCharacterError] = useState<string | null>(null)

  useEffect(() => {
    if (sessionLoading) return
    if (!session?.user.id) {
      clearCharacterList()
      clearCharacter()
      return
    }

    let cancelled = false
    const initialize = async () => {
      setSyncError(null)
      try {
        await runSync(session.user.id)
      } catch (error) {
        console.error("Character sync failed", error)
        if (!cancelled) setSyncError("Could not sync character data. Showing any locally available characters.")
      }
      if (!cancelled) await loadCharacters(session.user.id)
    }
    void initialize()
    return () => { cancelled = true }
  }, [sessionLoading, session?.user.id, loadCharacters, clearCharacterList, clearCharacter])

  useEffect(() => {
    clearCharacter()
    if (selectedCharacterId) {
      void loadCharacter(selectedCharacterId)
    }
  }, [selectedCharacterId, loadCharacter, clearCharacter])

  const selectedCharacter = characters.find((character) => character.id === selectedCharacterId) ?? null
  const closeSidebar = useCallback(() => setSidebarOpen(false), [])
  const openCreateDialog = useCallback(() => {
    setCreateCharacterError(null)
    setCreateDialogOpen(true)
  }, [])

  const handleCreateCharacter = useCallback(async (input: { name: string }) => {
    const userId = session?.user.id
    if (!userId) {
      setCreateCharacterError("Sign in before creating a character.")
      return
    }

    setIsCreatingCharacter(true)
    setCreateCharacterError(null)
    try {
      const characterId = await createCharacterRecord(userId, input)
      await loadCharacters(userId)
      selectCharacter(characterId)
      setActiveSection("summary")
      setSidebarOpen(false)
      setCreateDialogOpen(false)

      try {
        await runSync(userId)
      } catch (error) {
        console.warn("New character is saved locally but could not sync yet", error)
        setSyncError("Character saved locally. It will sync when the connection is available.")
      }
    } catch (error) {
      console.error("Failed to create character", error)
      setCreateCharacterError(error instanceof Error ? error.message : "Unable to create character.")
    } finally {
      setIsCreatingCharacter(false)
    }
  }, [session?.user.id, loadCharacters, selectCharacter])

  return (
    <main className="character-manager-page">
      <CharacterSidebar
        characters={characters}
        selectedCharacterId={selectedCharacterId}
        open={sidebarOpen}
        onClose={closeSidebar}
        onSelect={selectCharacter}
        onCreateCharacter={openCreateDialog}
        canCreateCharacter={!!session?.user.id}
      />

      <button
        type="button"
        className={`character-sidebar-toggle${sidebarOpen ? " is-open" : ""}`}
        onClick={() => setSidebarOpen((open) => !open)}
        aria-label={sidebarOpen ? "Hide character menu" : "Show character menu"}
        aria-expanded={sidebarOpen}
      >
        <span />
        <span />
        <span />
      </button>

      <div className={`character-manager-layout${sidebarOpen ? " has-sidebar" : ""}`}>
        <CharacterOverview
          character={selectedCharacter}
          onCreateCharacter={openCreateDialog}
          canCreateCharacter={!!session?.user.id}
        />

        <section className="character-workspace">
          <CharacterSectionNav activeSection={activeSection} onSelect={setActiveSection} />

          {sessionLoading || isLoadingCharacters || (selectedCharacterId && isLoadingCharacter) ? (
            <div className="character-manager-message">Loading your characters…</div>
          ) : !session ? (
            <div className="character-manager-message">
              <h2>Sign in to manage characters</h2>
              <p>Your character sheets are linked to your account and synced through Supabase.</p>
            </div>
          ) : characterError || characterLoadError ? (
            <div className="character-manager-message character-manager-message-warning">{characterError || characterLoadError}</div>
          ) : characters.length === 0 ? (
            <div className="character-manager-message">
              <h2>Your roster is empty</h2>
              <p>Use Create new character to start a sheet. It will appear here once created.</p>
            </div>
          ) : (
            <>
              {syncError && <div className="character-manager-sync-warning" role="status">{syncError}</div>}
              <CharacterSectionContent section={activeSection} />
            </>
          )}
        </section>
      </div>

      {createDialogOpen && (
        <CharacterCreateDialog
          isCreating={isCreatingCharacter}
          error={createCharacterError}
          onCancel={() => setCreateDialogOpen(false)}
          onCreate={handleCreateCharacter}
        />
      )}
    </main>
  )
}
