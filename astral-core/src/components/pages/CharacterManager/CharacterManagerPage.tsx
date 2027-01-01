import { useCallback, useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"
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
import type { CharacterSection } from "../../../types/Types"
import "../../styles/CharacterManager.scss"
import "../../styles/CharacterManagerRoster.scss"
import "../../styles/CharacterManagerSidebarActions.scss"
import "../../styles/CharacterManagerSidebarTop.scss"
// Keep compact styles last so they override the base Character Manager sheet styles.
import "../../styles/CharacterManagerCompactOverrides.scss"
import "../../styles/CharacterOverviewMobile.scss"

export default function CharacterManagerPage() {
  const { session, loading: sessionLoading } = useSession()
  const navigate = useNavigate()
  const userId = session?.user.id ?? null
  const characters = useCharacterManagerStore((state) => state.characters)
  const groups = useCharacterManagerStore((state) => state.groups)
  const selectedCharacterId = useCharacterManagerStore((state) => state.selectedCharacterId)
  const activeGroupId = useCharacterManagerStore((state) => state.activeGroupId)
  const isLoadingCharacters = useCharacterManagerStore((state) => state.isLoading)
  const characterError = useCharacterManagerStore((state) => state.error)
  const loadCharacters = useCharacterManagerStore((state) => state.loadCharacters)
  const selectCharacter = useCharacterManagerStore((state) => state.selectCharacter)
  const setActiveGroup = useCharacterManagerStore((state) => state.setActiveGroup)
  const createGroup = useCharacterManagerStore((state) => state.createGroup)
  const deleteGroup = useCharacterManagerStore((state) => state.deleteGroup)
  const moveCharacter = useCharacterManagerStore((state) => state.moveCharacter)
  const deleteCharacter = useCharacterManagerStore((state) => state.deleteCharacter)
  const clearCharacterList = useCharacterManagerStore((state) => state.clear)
  const loadCharacter = useCharacterStore((state) => state.loadCharacter)
  const clearCharacter = useCharacterStore((state) => state.clearCharacter)
  const updateCharacter = useCharacterStore((state) => state.updateCharacter)
  const patchCharacter = useCharacterManagerStore((state) => state.patchCharacter)
  const isLoadingCharacter = useCharacterStore((state) => state.isLoading)
  const loadedCharacterId = useCharacterStore((state) => state.data?.character.id ?? null)
  const characterLoadError = useCharacterStore((state) => state.error)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [hasLoadedLocalRoster, setHasLoadedLocalRoster] = useState(false)
  const [activeSection, setActiveSection] = useState<CharacterSection>("summary")
  const [syncError, setSyncError] = useState<string | null>(null)
  const [createDialogOpen, setCreateDialogOpen] = useState(false)
  const [isCreatingCharacter, setIsCreatingCharacter] = useState(false)
  const [createCharacterError, setCreateCharacterError] = useState<string | null>(null)

  const syncChanges = useCallback((ownerId: string) => {
    void runSync(ownerId).catch((error) => {
      console.warn("Character changes are saved locally but could not sync yet", error)
      const message = error instanceof Error ? error.message : ""
      setSyncError(message.startsWith("Some local deletions are still waiting to sync.")
        ? message
        : "Changes saved locally. They will sync when the connection is available.")
    })
  }, [])

  useEffect(() => {
    if (sessionLoading) return
    if (!userId) {
      setHasLoadedLocalRoster(false)
      clearCharacterList()
      clearCharacter()
      return
    }

    let cancelled = false
    const initialize = async () => {
      setSyncError(null)
      setHasLoadedLocalRoster(false)

      // IndexedDB is the fast first paint. Network sync runs independently and
      // refreshes the selected character after remote rows have been merged.
      await loadCharacters(userId)
      if (cancelled) return
      const initiallyCachedCharacterIds = new Set(
        useCharacterManagerStore.getState().characters.map((character) => character.id),
      )
      setHasLoadedLocalRoster(true)
      void runSync(userId).then(async () => {
        if (cancelled) return
        await loadCharacters(userId)
        const selectedId = useCharacterManagerStore.getState().selectedCharacterId
        if (selectedId && initiallyCachedCharacterIds.has(selectedId) && !cancelled) {
          await loadCharacter(selectedId, true)
        }
      }).catch((error) => {
        console.error("Character sync failed", error)
        if (!cancelled) setSyncError("Could not sync character data. Showing any locally available characters.")
      })
    }
    void initialize()
    return () => { cancelled = true }
  }, [sessionLoading, userId, loadCharacters, loadCharacter, clearCharacterList, clearCharacter])

  // A scheduled full re-fetch runs well after the local screen is visible.
  // Rehydrate Zustand from Dexie when it finishes so remote corrections are
  // reflected without forcing the user to reload or change characters.
  useEffect(() => {
    if (!userId) return
    let cancelled = false
    const handleFullRefresh = (event: Event) => {
      const detail = (event as CustomEvent<{ userId?: string }>).detail
      if (detail?.userId !== userId) return
      void (async () => {
        await loadCharacters(userId)
        if (cancelled) return
        const selectedId = useCharacterManagerStore.getState().selectedCharacterId
        if (selectedId) await loadCharacter(selectedId, true)
      })().catch((error) => console.warn("Could not rehydrate character data after background refresh", error))
    }
    window.addEventListener("astral-core:character-full-refresh", handleFullRefresh)
    return () => {
      cancelled = true
      window.removeEventListener("astral-core:character-full-refresh", handleFullRefresh)
    }
  }, [userId, loadCharacters, loadCharacter])

  useEffect(() => {
    if (selectedCharacterId) void loadCharacter(selectedCharacterId)
    else clearCharacter()
  }, [selectedCharacterId, loadCharacter, clearCharacter])

  const selectedCharacter = characters.find((character) => character.id === selectedCharacterId) ?? null
  const openCreateDialog = useCallback(() => {
    setCreateCharacterError(null)
    setCreateDialogOpen(true)
  }, [])

  const handleCreateCharacter = useCallback(async (input: { name: string; initialAstralCoreId: string; originPerkIds: string[]; disadvantagePerkIds: string[] }) => {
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
      setActiveGroup("all")
      setActiveSection("summary")
      setCreateDialogOpen(false)
      syncChanges(userId)
    } catch (error) {
      console.error("Failed to create character", error)
      setCreateCharacterError(error instanceof Error ? error.message : "Unable to create character.")
    } finally {
      setIsCreatingCharacter(false)
    }
  }, [userId, loadCharacters, selectCharacter, setActiveGroup, syncChanges])

  const handleCreateGroup = useCallback(async (name: string) => {
    if (!userId) throw new Error("Sign in before creating a group.")
    await createGroup(userId, name)
    syncChanges(userId)
  }, [userId, createGroup, syncChanges])

  const handleDeleteGroup = useCallback(async (groupId: string) => {
    await deleteGroup(groupId)
    if (userId) syncChanges(userId)
  }, [deleteGroup, userId, syncChanges])

  const handleMoveCharacter = useCallback(async (characterId: string, groupId: string | null, beforeCharacterId?: string) => {
    await moveCharacter(characterId, groupId, beforeCharacterId)
    if (userId) syncChanges(userId)
  }, [moveCharacter, userId, syncChanges])

  const handleDeleteCharacter = useCallback(async (characterId: string) => {
    await deleteCharacter(characterId)
    clearCharacter()
    if (userId) syncChanges(userId)
  }, [deleteCharacter, clearCharacter, userId, syncChanges])

  const handleImageChange = useCallback(async (imageUrl: string) => {
    if (!userId) return
    await updateCharacter({ image_url: imageUrl })
    await loadCharacters(userId)
    syncChanges(userId)
  }, [userId, updateCharacter, loadCharacters, syncChanges])

  const handleNameSave = useCallback(async (name: string) => {
    if (!userId || !selectedCharacterId) return
    try {
      await updateCharacter({ name })
      patchCharacter(selectedCharacterId, { name })
      syncChanges(userId)
    } catch (error) {
      console.error("Failed to update character name", error)
      setSyncError("The name could not be saved locally. Please try again.")
    }
  }, [userId, selectedCharacterId, updateCharacter, patchCharacter, syncChanges])

  const handlePublishableChange = useCallback(async (publishable: boolean) => {
    if (!userId || !selectedCharacterId) return
    const status = publishable ? "active" : "hidden"
    try {
      await updateCharacter({ status })
      patchCharacter(selectedCharacterId, { status })
      syncChanges(userId)
    } catch (error) {
      console.error("Failed to update character publication state", error)
      setSyncError("The character visibility setting could not be saved. Please try again.")
    }
  }, [userId, selectedCharacterId, updateCharacter, patchCharacter, syncChanges])

  return (
    <main className="character-manager-page">
      <CharacterSidebar
        characters={characters}
        groups={groups}
        activeGroupId={activeGroupId}
        selectedCharacterId={selectedCharacterId}
        open={sidebarOpen}
        onSelect={selectCharacter}
        onSelectGroup={setActiveGroup}
        onCreateGroup={handleCreateGroup}
        onDeleteGroup={handleDeleteGroup}
        onMoveCharacter={handleMoveCharacter}
        onCreateCharacter={openCreateDialog}
        onDeleteCharacter={handleDeleteCharacter}
        onMainMenu={() => navigate("/")}
        canCreateCharacter={!!userId}
      />

      <button
        type="button"
        className={`character-sidebar-toggle${sidebarOpen ? " is-open" : ""}`}
        onClick={() => setSidebarOpen((open) => !open)}
        aria-label={sidebarOpen ? "Hide character menu" : "Show character menu"}
        aria-expanded={sidebarOpen}
      >
        <span /><span /><span />
      </button>

      <div className={`character-manager-layout${sidebarOpen ? " has-sidebar" : ""}`}>
        <CharacterOverview
          character={selectedCharacter}
          onCreateCharacter={openCreateDialog}
          onImageChange={handleImageChange}
          onNameSave={handleNameSave}
          canCreateCharacter={!!userId}
        />

        <section className="character-workspace">
          <CharacterSectionNav activeSection={activeSection} onSelect={setActiveSection} />

          {sessionLoading || (userId && !hasLoadedLocalRoster) || (!hasLoadedLocalRoster && isLoadingCharacters) || (selectedCharacterId && isLoadingCharacter && loadedCharacterId !== selectedCharacterId) ? (
            <div className="character-manager-message">Loading your characters…</div>
          ) : !session ? (
            <div className="character-manager-message"><h2>Sign in to manage characters</h2><p>{""}</p></div>
          ) : characterError || characterLoadError ? (
            <div className="character-manager-message character-manager-message-warning">{characterError || characterLoadError}</div>
          ) : characters.length === 0 ? (
            <div className="character-manager-message"><h2>Your roster is empty</h2><p>{""}</p></div>
          ) : (
            <>
              {syncError && <div className="character-manager-sync-warning" role="status">{syncError}</div>}
              <CharacterSectionContent key={selectedCharacterId ?? "no-character"} section={activeSection} onPublishableChange={handlePublishableChange} />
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
          ownerId={userId}
        />
      )}
    </main>
  )
}
