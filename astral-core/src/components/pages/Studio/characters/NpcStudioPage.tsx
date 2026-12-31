import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type Dispatch,
  type SetStateAction,
  type FormEvent,
} from "react"
import { useSession } from "../../../../db/useSession"
import { useAdminModeStore } from "../../../../db/store/AdminModeStore"
import { useTagStore } from "../../../../db/store/TagStore"
import { supabase } from "../../../../db/Supabase"
import { getCreatorIdentity } from "../../../../services/CreatorService"
import {
  fetchNpcEditorRecord,
  fetchOwnedNpcSummaries,
  saveNpcRecord,
  type NpcEditorPayload,
  type PublishedCharacterSummary,
} from "../../../../services/CharacterPublishingService"
import { fetchPerks } from "../../../../services/PerkService"
import { fetchAllSkillsFull } from "../../../../services/SkillService"
import { fetchItems } from "../../../../services/ItemService"
import type { Item, Perk, SkillWithModules } from "../../../../types/Types"
import SearchBar from "../../../ui/SearchBar"
import ItemList from "../../../ui/ItemList"
import IconUploader from "../../../ui/IconUploader"
import StatDie from "../../../ui/StatDie"
import Tag from "../../../ui/Tag"
import RichTextEditor from "../../../ui/RichTextEditor"
import { FormSelect } from "../../../ui/FormControls"
import { TagPickerModal } from "../../../ui/RichTextModals"
import {
  fetchNpcSecondaryStatValues,
  npcSecondaryNumericValue,
  saveNpcSecondaryStatValues,
} from "../../../../services/NpcSecondaryStatService"
import NpcStudioItemCard from "./NpcStudioItemCard"
import NpcContentPickerModal, { type NpcPickerKind } from "./NpcContentPickerModal"
import "../../../styles/CatalogBrowser.scss"
import "../../../styles/ItemEditor.scss"
import "../../../styles/ModuleEditor.scss"
import "../../../styles/PerkEditor.scss"
import "../../../styles/RichTextEditor.scss"
import "../../../styles/PublishedCharacters.scss"
import "../../../styles/NpcStudioRefinements.scss"

interface SecondaryDraft {
  id: string
  label: string
  value: string
  position: number
  inherited: boolean
}

const SECONDARY_DEFINITIONS = [
  ["HP", 24],
  ["EP", 8],
  ["DF", 8],
  ["DM", 8],
  ["IMPR", 1],
  ["MOV", 8],
  ["ATK", 0],
  ["DMG", 0],
] as const

function createDefaultSecondary(): SecondaryDraft[] {
  return SECONDARY_DEFINITIONS.map(([label, value], position) => ({
    id: crypto.randomUUID(),
    label,
    value: String(value),
    position,
    inherited: false,
  }))
}

function normalizeSecondary(rows: SecondaryDraft[]): SecondaryDraft[] {
  const values = new Map(
    rows.map((row) => [
      row.label.trim().toUpperCase(),
      String(row.value ?? ""),
    ])
  )

  const ids = new Map(
    rows.map((row) => [
      row.label.trim().toUpperCase(),
      row.id,
    ])
  )

  const inherited = new Map(
    rows.map((row) => [
      row.label.trim().toUpperCase(),
      Boolean(row.inherited),
    ])
  )

  return SECONDARY_DEFINITIONS.map(([label, fallback], position) => ({
    id: ids.get(label) ?? crypto.randomUUID(),
    label,
    value: values.get(label) ?? String(fallback),
    position,
    inherited: inherited.get(label) ?? false,
  }))
}

function canonicalTag(slug: string): string {
  return slug.trim().toLocaleLowerCase() === "invocation"
    ? "Invocation"
    : slug.trim()
}

function tagDisplaySlug(tag: string): string {
  return tag.toLocaleLowerCase()
}

function includesQuery(value: string | null | undefined, query: string): boolean {
  return Boolean(value?.toLocaleLowerCase().includes(query))
}

/**
 * When an NPC was originally saved with the user's email as its creator tag,
 * replace that legacy value with the shared Creator Studio display name.
 *
 * Any other existing creator attribution is preserved.
 */
function resolveNpcCreatorTag(
  existingNpc: PublishedCharacterSummary | undefined,
  currentCreatorTag: string | null,
  userEmail: string | null | undefined
): string | null {
  if (!existingNpc) return currentCreatorTag

  const existingTag = existingNpc.creator_tag?.trim() || null
  const normalizedEmail = userEmail?.trim().toLocaleLowerCase() || null

  if (!existingTag) return currentCreatorTag

  const isLegacyEmail =
    normalizedEmail !== null &&
    existingTag.toLocaleLowerCase() === normalizedEmail

  return isLegacyEmail ? currentCreatorTag : existingTag
}

export default function NpcStudioPage() {
  const { session, loading: sessionLoading } = useSession()

  // Use the same global Admin Mode as Creator Studio.
  const adminMode = useAdminModeStore((state) => state.adminMode)

  // This identity also verifies the admin role before assigning system
  // ownership. A stale local Admin Mode value cannot grant admin ownership.
  const creatorIdentity = useMemo(
    () => getCreatorIdentity(session, adminMode),
    [session, adminMode]
  )

  const userId = session?.user.id ?? null

  const tagsLoaded = useTagStore((state) => state.loaded)
  const loadTags = useTagStore((state) => state.loadTags)

  const [npcRows, setNpcRows] = useState<PublishedCharacterSummary[]>([])
  const [perks, setPerks] = useState<Perk[]>([])
  const [skills, setSkills] = useState<SkillWithModules[]>([])
  const [equipment, setEquipment] = useState<Item[]>([])
  const [consumables, setConsumables] = useState<Item[]>([])

  const [loading, setLoading] = useState(true)
  const [listError, setListError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [search, setSearch] = useState("")
  const [editorOpen, setEditorOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)

  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  const [imageUrl, setImageUrl] = useState("")
  const [tags, setTags] = useState<string[]>([])

  const [showTagPicker, setShowTagPicker] = useState(false)
  const [pickerKind, setPickerKind] = useState<NpcPickerKind | null>(null)

  const [published, setPublished] = useState(true)

  const [primary, setPrimary] = useState({
    mig: 8,
    dex: 8,
    wlp: 8,
    int: 8,
    stl: 8,
  })

  const [secondary, setSecondary] = useState<SecondaryDraft[]>(
    createDefaultSecondary
  )

  const [perkIds, setPerkIds] = useState<string[]>([])
  const [skillIds, setSkillIds] = useState<string[]>([])
  const [itemIds, setItemIds] = useState<string[]>([])

  const isInvocationNpc = tags.some(
    (tag) => tag.trim().toLocaleLowerCase() === "invocation"
  )

  useEffect(() => {
    if (!tagsLoaded) void loadTags()
  }, [tagsLoaded, loadTags])

  const reloadNpcs = useCallback(async () => {
    if (!userId) {
      setNpcRows([])
      return
    }

    const rows = await fetchOwnedNpcSummaries(userId)
    setNpcRows(rows)
  }, [userId])

  useEffect(() => {
    if (sessionLoading) return

    if (!userId) {
      setLoading(false)
      return
    }

    let cancelled = false

    setLoading(true)
    setListError(null)

    void Promise.all([
      reloadNpcs(),

      fetchPerks().then((rows) =>
        rows.filter((perk) => perk.perk_type !== "Restricción")
      ),

      fetchAllSkillsFull(),

      fetchItems().then((rows) => ({
        equipment: rows.filter(
          (item) => item.item_type === "equipment"
        ),
        consumables: rows.filter(
          (item) => item.item_type === "consumable"
        ),
      })),
    ])
      .then(([, perkRows, skillRows, itemGroups]) => {
        if (cancelled) return

        setPerks(perkRows)
        setSkills(skillRows)
        setEquipment(itemGroups.equipment)
        setConsumables(itemGroups.consumables)
      })
      .catch((reason) => {
        console.error("Could not load NPC data", reason)

        if (!cancelled) {
          setListError(
            "NPC data could not be loaded. Check the character studio migration and permissions."
          )
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [sessionLoading, userId, reloadNpcs])

  const resetEditor = useCallback(() => {
    setEditorOpen(true)
    setEditingId(null)

    setName("")
    setDescription("")
    setImageUrl("")
    setTags([])

    setPublished(true)

    setPrimary({
      mig: 8,
      dex: 8,
      wlp: 8,
      int: 8,
      stl: 8,
    })

    setSecondary(createDefaultSecondary())

    setPerkIds([])
    setSkillIds([])
    setItemIds([])

    setPickerKind(null)
    setShowTagPicker(false)
    setError(null)
  }, [])

  const startEdit = async (npcId: string) => {
    if (!userId) return

    setError(null)

    try {
      const [record, secondaryTextRows] = await Promise.all([
        fetchNpcEditorRecord(npcId, userId),
        fetchNpcSecondaryStatValues(npcId),
      ])

      setEditingId(record.id)
      setName(record.name)
      setDescription(record.description)
      setImageUrl(record.image_url)
      setTags(record.tags.map(canonicalTag))
      setPublished(record.published)
      setPrimary(record.primary)

      const textByLabel = new Map(
        secondaryTextRows.map((entry) => [
          entry.label.trim().toUpperCase(),
          entry.value,
        ])
      )

      const inheritedByLabel = new Map(
        secondaryTextRows.map((entry) => [
          entry.label.trim().toUpperCase(),
          entry.inherited,
        ])
      )

      setSecondary(
        normalizeSecondary(
          record.secondary.map((entry) => ({
            ...entry,
            value:
              textByLabel.get(entry.label.trim().toUpperCase()) ??
              String(entry.value),
            inherited:
              inheritedByLabel.get(entry.label.trim().toUpperCase()) ??
              Boolean(entry.inherited),
          }))
        )
      )

      setPerkIds(record.perkIds)
      setSkillIds(record.skillIds)
      setItemIds(record.itemIds)

      setPickerKind(null)
      setEditorOpen(true)
    } catch (reason) {
      console.error("Could not open NPC", reason)

      setError(
        reason instanceof Error
          ? reason.message
          : "This NPC could not be opened."
      )

      setEditorOpen(true)
    }
  }

  const selectedPerks = useMemo(
    () =>
      perkIds.map((id) => ({
        id,
        name:
          perks.find((entry) => entry.id === id)?.name ??
          "Unavailable perk",
      })),
    [perkIds, perks]
  )

  const selectedSkills = useMemo(
    () =>
      skillIds.map((id) => ({
        id,
        name:
          skills.find((entry) => entry.id === id)?.name ??
          "Unavailable skill",
      })),
    [skillIds, skills]
  )

  const selectedItems = useMemo(() => {
    const itemById = new Map(
      [...equipment, ...consumables].map((entry) => [
        entry.id,
        entry,
      ])
    )

    return itemIds.map((id) => ({
      id,
      name: itemById.get(id)?.name ?? "Unavailable item",
    }))
  }, [itemIds, equipment, consumables])

  const visibleNpcs = useMemo(() => {
    const query = search.trim().toLocaleLowerCase()

    if (!query) return npcRows

    return npcRows.filter((npc) =>
      [
        npc.name,
        npc.description,
        npc.creator_tag ?? "",
        ...npc.tags,
      ].some((value) => includesQuery(value, query))
    )
  }, [npcRows, search])

  const updateSecondary = (id: string, value: string) => {
    setSecondary((rows) =>
      rows.map((row) =>
        row.id === id ? { ...row, value } : row
      )
    )
  }

  const toggleSecondaryInherited = (
    id: string,
    inherited: boolean
  ) => {
    setSecondary((rows) =>
      rows.map((row) =>
        row.id === id ? { ...row, inherited } : row
      )
    )
  }

  const toggleSelectedId = (
    setter: Dispatch<SetStateAction<string[]>>,
    id: string
  ) => {
    setter((current) =>
      current.includes(id)
        ? current.filter((entry) => entry !== id)
        : [...current, id]
    )
  }

  const togglePickerSelection = (
    kind: NpcPickerKind,
    id: string
  ) => {
    if (kind === "perks") {
      toggleSelectedId(setPerkIds, id)
    } else if (kind === "skills") {
      toggleSelectedId(setSkillIds, id)
    } else {
      toggleSelectedId(setItemIds, id)
    }
  }

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (!userId) {
      setError("Sign in before saving an NPC.")
      return
    }

    if (!name.trim()) {
      setError("An NPC name is required.")
      return
    }

    setSaving(true)
    setError(null)

    try {
      const normalizedSecondary = normalizeSecondary(secondary)

      const defaultsByLabel = new Map<string, number>(
        SECONDARY_DEFINITIONS.map(
          ([label, fallback]) => [label, fallback] as [string, number]
        )
      )

      const payload: NpcEditorPayload = {
        id: editingId ?? undefined,
        name,
        description,
        image_url: imageUrl,
        tags: [
          ...new Set(
            tags.map(canonicalTag).filter(Boolean)
          ),
        ],
        published,
        inheritStats: false,
        inheritSkills: false,
        primary,

        secondary: normalizedSecondary.map((entry) => ({
          ...entry,
          value: npcSecondaryNumericValue(
            entry.value,
            defaultsByLabel.get(entry.label) ?? 0
          ),
          inherited: entry.inherited,
        })),

        perkIds,
        skillIds,
        itemIds,
      }

      // Always use the same identity resolver as the other Studio editors.
      // This takes the display name from the shared creator identity and
      // respects the existing global Admin Mode for system ownership.
      const creatorTag = creatorIdentity.creator_tag

      const existingNpc = editingId
        ? npcRows.find((npc) => npc.id === editingId)
        : undefined

      // Preserve the original creator unless the old tag is the current
      // user's email (legacy NPC data) or the creator tag is missing.
      const savedCreatorTag = resolveNpcCreatorTag(
        existingNpc,
        creatorTag,
        session?.user.email
      )

      const savedId = await saveNpcRecord(
        userId,
        creatorTag,
        payload
      )

      // New NPCs use the shared Creator Identity.
      // Existing NPCs retain their original ownership and attribution,
      // including system-owned NPCs edited by an administrator.
      const createdBy =
        existingNpc?.created_by ?? creatorIdentity.created_by

      const { error: creatorIdentityError } = await supabase
        .from("characters")
        .update({
          created_by: createdBy,
          creator_tag: savedCreatorTag,
        })
        .eq("id", savedId)
        .eq("user_id", userId)

      if (creatorIdentityError) throw creatorIdentityError

      await saveNpcSecondaryStatValues(
        savedId,
        normalizedSecondary
      )

      await reloadNpcs()

      setEditingId(savedId)
      setEditorOpen(true)
    } catch (reason) {
      console.error("Could not save NPC", reason)

      setError(
        reason instanceof Error
          ? reason.message
          : "NPC could not be saved."
      )
    } finally {
      setSaving(false)
    }
  }

  if (sessionLoading || loading) {
    return (
      <main className="catalog-browser">
        <div className="item-list-state">Loading…</div>
      </main>
    )
  }

  if (!session) {
    return (
      <main className="catalog-browser">
        <div className="item-list-state">
          Sign in to create and manage NPCs.
        </div>
      </main>
    )
  }

  return (
    <main className="catalog-browser npc-studio-page">
      <header className="catalog-browser-header">
        <h1>NPC Studio</h1>
      </header>

      <div className="catalog-browser-layout">
        <section className="catalog-browser-left">
          <SearchBar
            value={search}
            onChange={setSearch}
            placeholder="Search NPCs…"
          />

          <button
            type="button"
            className="studio-add-btn"
            onClick={resetEditor}
          >
            + New NPC
          </button>

          <ItemList
            items={visibleNpcs}
            loading={loading}
            error={listError}
            getId={(npc) => npc.id}
            selectedId={editingId}
            onSelect={(npc) => {
              void startEdit(npc.id)
            }}
            ItemCard={NpcStudioItemCard}
            emptyMessage="You haven't created any NPCs yet."
            estimateRowHeight={82}
          />
        </section>

        <section className="catalog-browser-right">
          {!editorOpen ? (
            <div className="detail-panel is-empty">
              <p>Select an NPC or create a new one.</p>
            </div>
          ) : (
            <form
              className="item-editor npc-editor-form"
              onSubmit={(event) => void handleSave(event)}
            >
              <header className="item-editor-header">
                <IconUploader
                  value={imageUrl}
                  onChange={setImageUrl}
                  size={76}
                  processingPreset="portrait"
                />

                <div className="item-editor-title-fields">
                  <span className="item-editor-type-label">
                    NPC
                  </span>

                  <input
                    className="item-editor-name"
                    value={name}
                    onChange={(event) =>
                      setName(event.target.value)
                    }
                    required
                    maxLength={100}
                    placeholder="NPC name"
                  />
                </div>
              </header>

              {error && (
                <div
                  className="item-editor-error"
                  role="alert"
                >
                  {error}
                </div>
              )}

              <section className="item-editor-section">
                <div className="item-editor-section-header">
                  <span className="item-editor-label">
                    Primary stats
                  </span>
                </div>

                <div className="npc-primary-stat-inputs">
                  {(
                    ["mig", "dex", "wlp", "int", "stl"] as const
                  ).map((stat) => (
                    <label key={stat}>
                      <StatDie stat={stat} size={30} />

                      <FormSelect
                        className="npc-primary-stat-select"
                        aria-label={`${stat.toUpperCase()} die value`}
                        value={primary[stat]}
                        onChange={(event) =>
                          setPrimary((current) => ({
                            ...current,
                            [stat]: Number(event.target.value),
                          }))
                        }
                      >
                        {[6, 8, 10, 12].map((die) => (
                          <option key={die} value={die}>
                            d{die}
                          </option>
                        ))}
                      </FormSelect>
                    </label>
                  ))}
                </div>
              </section>

              <section className="item-editor-section">
                <div className="item-editor-section-header">
                  <span className="item-editor-label">
                    Secondary stats
                  </span>
                </div>

                {isInvocationNpc && (
                  <p className="npc-secondary-inheritance-hint">
                    Inherited values add this NPC's modifier to the
                    active character's matching secondary stat.
                  </p>
                )}

                <div
                  className={`npc-secondary-edit-list${isInvocationNpc ? " is-invocation" : ""}`}
                >
                  {secondary.map((stat) => (
                    <div
                      className={`npc-secondary-edit-row${isInvocationNpc ? " is-invocation" : ""}`}
                      key={stat.id}
                    >
                      <strong>{stat.label}</strong>

                      <input
                        aria-label={`${stat.label} value`}
                        type="text"
                        inputMode="text"
                        maxLength={32}
                        placeholder={
                          stat.inherited
                            ? "Modifier (e.g. +2)"
                            : "e.g. HR+5"
                        }
                        value={stat.value}
                        onChange={(event) =>
                          updateSecondary(
                            stat.id,
                            event.target.value
                          )
                        }
                      />

                      {isInvocationNpc && (
                        <label className="npc-secondary-inherit-toggle">
                          <input
                            type="checkbox"
                            checked={stat.inherited}
                            onChange={(event) =>
                              toggleSecondaryInherited(
                                stat.id,
                                event.target.checked
                              )
                            }
                          />
                          <span>Inherited</span>
                        </label>
                      )}
                    </div>
                  ))}
                </div>
              </section>

              <section className="item-editor-section npc-content-section">
                <div className="item-editor-section-header">
                  <span className="item-editor-label">
                    Perks
                  </span>

                  <button
                    type="button"
                    className="item-editor-add-btn"
                    onClick={() => setPickerKind("perks")}
                  >
                    Choose perks
                  </button>
                </div>

                <div className="npc-selected-content-list">
                  {selectedPerks.length ? (
                    selectedPerks.map((entry) => (
                      <div
                        className="npc-selected-content-entry"
                        key={entry.id}
                      >
                        <span>{entry.name}</span>

                        <button
                          type="button"
                          onClick={() =>
                            toggleSelectedId(
                              setPerkIds,
                              entry.id
                            )
                          }
                          aria-label={`Remove ${entry.name}`}
                        >
                          <svg
                            viewBox="0 0 16 16"
                            aria-hidden="true"
                          >
                            <path d="M3 3l10 10M13 3 3 13" />
                          </svg>
                        </button>
                      </div>
                    ))
                  ) : (
                    <p className="npc-content-empty">
                      No perks selected.
                    </p>
                  )}
                </div>
              </section>

              <section className="item-editor-section npc-content-section">
                <div className="item-editor-section-header">
                  <span className="item-editor-label">
                    Skills
                  </span>

                  <button
                    type="button"
                    className="item-editor-add-btn"
                    onClick={() => setPickerKind("skills")}
                  >
                    Choose skills
                  </button>
                </div>

                <div className="npc-selected-content-list">
                  {selectedSkills.length ? (
                    selectedSkills.map((entry) => (
                      <div
                        className="npc-selected-content-entry"
                        key={entry.id}
                      >
                        <span>{entry.name}</span>

                        <button
                          type="button"
                          onClick={() =>
                            toggleSelectedId(
                              setSkillIds,
                              entry.id
                            )
                          }
                          aria-label={`Remove ${entry.name}`}
                        >
                          <svg
                            viewBox="0 0 16 16"
                            aria-hidden="true"
                          >
                            <path d="M3 3l10 10M13 3 3 13" />
                          </svg>
                        </button>
                      </div>
                    ))
                  ) : (
                    <p className="npc-content-empty">
                      No skills selected.
                    </p>
                  )}
                </div>
              </section>

              <section className="item-editor-section npc-content-section">
                <div className="item-editor-section-header">
                  <span className="item-editor-label">
                    Items
                  </span>

                  <button
                    type="button"
                    className="item-editor-add-btn"
                    onClick={() => setPickerKind("equipment")}
                  >
                    Choose items
                  </button>
                </div>

                <div className="npc-selected-content-list">
                  {selectedItems.length ? (
                    selectedItems.map((entry) => (
                      <div
                        className="npc-selected-content-entry"
                        key={entry.id}
                      >
                        <span>{entry.name}</span>

                        <button
                          type="button"
                          onClick={() =>
                            toggleSelectedId(
                              setItemIds,
                              entry.id
                            )
                          }
                          aria-label={`Remove ${entry.name}`}
                        >
                          <svg
                            viewBox="0 0 16 16"
                            aria-hidden="true"
                          >
                            <path d="M3 3l10 10M13 3 3 13" />
                          </svg>
                        </button>
                      </div>
                    ))
                  ) : (
                    <p className="npc-content-empty">
                      No items selected.
                    </p>
                  )}
                </div>
              </section>

              <section className="item-editor-section">
                <div className="item-editor-section-header">
                  <span className="item-editor-label">
                    Tags
                  </span>
                </div>

                <div className="perk-editor-tag-list npc-editor-tag-list">
                  {tags.map((tag) => (
                    <span
                      key={tag}
                      className="perk-editor-tag-pill"
                    >
                      {tag === "Invocation" ? (
                        <Tag
                          slug={tagDisplaySlug(tag)}
                          nonInteractive
                        >
                          Invocation
                        </Tag>
                      ) : (
                        <Tag
                          slug={tagDisplaySlug(tag)}
                          nonInteractive
                        />
                      )}

                      <button
                        type="button"
                        className="perk-editor-tag-remove"
                        onClick={() =>
                          setTags((current) =>
                            current.filter(
                              (entry) => entry !== tag
                            )
                          )
                        }
                        aria-label={`Remove ${tag}`}
                      >
                        ×
                      </button>
                    </span>
                  ))}

                  {!tags.some(
                    (tag) =>
                      tag.toLocaleLowerCase() === "invocation"
                  ) && (
                    <button
                      type="button"
                      className="perk-editor-tag-add"
                      onClick={() =>
                        setTags((current) => [
                          ...current,
                          "Invocation",
                        ])
                      }
                    >
                      + Invocation
                    </button>
                  )}

                  <button
                    type="button"
                    className="perk-editor-tag-add"
                    onClick={() => setShowTagPicker(true)}
                  >
                    + Tag
                  </button>
                </div>
              </section>

              <section className="item-editor-description-section npc-editor-description-bottom">
                <label className="npc-editor-field">
                  <span className="item-editor-label">
                    Description
                  </span>

                  <RichTextEditor
                    value={description}
                    onChange={setDescription}
                    minHeight={110}
                    placeholder="Describe this NPC…"
                  />
                </label>
              </section>

              <footer className="item-editor-footer">
                <label className="item-editor-publish">
                  <input
                    type="checkbox"
                    checked={published}
                    onChange={(event) =>
                      setPublished(event.target.checked)
                    }
                  />
                  <span>Publish NPC in the Catalog</span>
                </label>

                <button
                  type="submit"
                  className="item-editor-save"
                  disabled={saving}
                >
                  {saving
                    ? "Saving…"
                    : editingId
                      ? "Save changes"
                      : "Create NPC"}
                </button>
              </footer>
            </form>
          )}
        </section>
      </div>

      {showTagPicker && (
        <TagPickerModal
          onPick={(slug) => {
            const value = canonicalTag(slug)

            setTags((current) =>
              current.includes(value)
                ? current
                : [...current, value]
            )

            setShowTagPicker(false)
          }}
          onClose={() => setShowTagPicker(false)}
        />
      )}

      {pickerKind && (
        <NpcContentPickerModal
          kind={pickerKind}
          perks={perks}
          skills={skills}
          equipment={equipment}
          consumables={consumables}
          selectedIdsByKind={{
            perks: perkIds,
            skills: skillIds,
            equipment: itemIds,
          }}
          onToggle={togglePickerSelection}
          onClose={() => setPickerKind(null)}
        />
      )}
    </main>
  )
}