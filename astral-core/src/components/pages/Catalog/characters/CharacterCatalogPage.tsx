import { useCallback, useMemo, useState } from "react"
import { useNavigate } from "react-router-dom"
import { useSession } from "../../../../db/useSession"
import { runSync } from "../../../../db/sync/SyncManager"
import { useCharacterManagerStore } from "../../../../manager/CharacterManagerStore"
import {
  fetchPublishedCharacterSummaries,
  importPublishedCharacter,
  type PublishedCharacterSummary,
} from "../../../../services/CharacterPublishingService"
import { applyNpcSecondaryStatTextToSummaries } from "../../../../services/NpcSecondaryStatService"
import type { CatalogBrowserConfig } from "../../../../types/Types"
import CatalogBrowserPage from "../CatalogBrowserPage"
import CharacterCatalogItemCard from "./CharacterCatalogItemCard"
import PublishedCharacterDetailView from "./PublishedCharacterDetailView"
import "../../../styles/PublishedCharacters.scss"
import "../../../styles/CharacterCatalogRefinements.scss"

type CatalogTab = "character" | "npc"

export default function CharacterCatalogPage() {
  const { session } = useSession()
  const navigate = useNavigate()

  const loadCharacters = useCharacterManagerStore(
    (state) => state.loadCharacters
  )
  const selectCharacter = useCharacterManagerStore(
    (state) => state.selectCharacter
  )

  const [tab, setTab] = useState<CatalogTab>("character")
  const [error, setError] = useState<string | null>(null)
  const [importingId, setImportingId] = useState<string | null>(null)

  const importCharacter = useCallback(async (characterId: string) => {
    if (!session?.user.id) {
      setError("Sign in to import a character.")
      return
    }

    setImportingId(characterId)
    setError(null)

    try {
      const localId = await importPublishedCharacter(
        characterId,
        session.user.id
      )

      await loadCharacters(session.user.id)
      selectCharacter(localId)

      void runSync(session.user.id).catch((reason) =>
        console.warn(
          "Imported character will sync when connection is available",
          reason
        )
      )

      navigate("/characters")
    } catch (reason) {
      console.error("Could not import published character", reason)
      setError(
        reason instanceof Error
          ? reason.message
          : "The character could not be imported."
      )
    } finally {
      setImportingId(null)
    }
  }, [
    session?.user.id,
    loadCharacters,
    selectCharacter,
    navigate,
  ])

  const DetailView = useMemo(
    () =>
      function CharacterDetail({
        item,
      }: {
        item: PublishedCharacterSummary
      }) {
        return (
          <PublishedCharacterDetailView
            item={item}
            onImport={
              tab === "character"
                ? () => void importCharacter(item.id)
                : undefined
            }
            importDisabled={!session?.user.id}
            importBusy={importingId === item.id}
          />
        )
      },
    [tab, importCharacter, session?.user.id, importingId]
  )

  const config = useMemo<CatalogBrowserConfig<PublishedCharacterSummary>>(
    () => ({
      collection: tab === "character" ? "characters" : "NPCs",
      title: tab === "character" ? "Characters" : "NPCs",

      load: async () =>
        applyNpcSecondaryStatTextToSummaries(
          await fetchPublishedCharacterSummaries(tab)
        ),

      getId: (item) => item.id,

      searchMatch: (item, query) => [
        item.name,
        item.description,
        item.creator_tag ?? "",
        ...item.tags,
        ...item.perks,
        ...item.skills,
        ...item.equipment,
      ].some((value) => value.toLowerCase().includes(query)),

      sort: (a, b) => a.name.localeCompare(b.name),
      filters: [],
      ItemCard: CharacterCatalogItemCard,
      DetailView,
      EmptyDetail: (
        <p>
          Select a {tab === "character" ? "character" : "NPC"} to view its
          summary.
        </p>
      ),
    }),
    [tab, DetailView]
  )

  const toolbar = (
    <div className="published-character-toolbar">
      <div
        className="published-character-tabs"
        role="tablist"
        aria-label="Character catalog type"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === "character"}
          className={tab === "character" ? "is-active" : ""}
          onClick={() => {
            setTab("character")
            setError(null)
          }}
        >
          Characters
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={tab === "npc"}
          className={tab === "npc" ? "is-active" : ""}
          onClick={() => {
            setTab("npc")
            setError(null)
          }}
        >
          NPCs
        </button>
      </div>

      {error && (
        <p className="published-character-error" role="alert">
          {error}
        </p>
      )}
    </div>
  )

  return <CatalogBrowserPage config={config} toolbar={toolbar} />
}