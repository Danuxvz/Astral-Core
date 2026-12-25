import { useMemo, useState, type DragEvent, type FormEvent } from "react"
import type { Character, CharacterGroup, LocalContent } from "../../../types/Types"
import type { CharacterGroupFilter } from "../../../manager/CharacterManagerStore"
import { FormInput } from "../../ui/FormControls"

interface CharacterSidebarProps {
  characters: LocalContent<Character>[]
  groups: LocalContent<CharacterGroup>[]
  activeGroupId: CharacterGroupFilter
  selectedCharacterId: string | null
  open: boolean
  onClose: () => void
  onSelect: (id: string) => void
  onSelectGroup: (groupId: CharacterGroupFilter) => void
  onCreateGroup: (name: string) => Promise<void>
  onDeleteGroup: (groupId: string) => Promise<void>
  onMoveCharacter: (characterId: string, groupId: string | null, beforeCharacterId?: string) => Promise<void>
  onCreateCharacter: () => void
  canCreateCharacter: boolean
}

const readDraggedCharacter = (event: DragEvent): string | null =>
  event.dataTransfer.getData("text/plain") || null

export default function CharacterSidebar({
  characters,
  groups,
  activeGroupId,
  selectedCharacterId,
  open,
  onClose,
  onSelect,
  onSelectGroup,
  onCreateGroup,
  onDeleteGroup,
  onMoveCharacter,
  onCreateCharacter,
  canCreateCharacter,
}: CharacterSidebarProps) {
  const [addingGroup, setAddingGroup] = useState(false)
  const [newGroupName, setNewGroupName] = useState("")
  const [groupError, setGroupError] = useState<string | null>(null)

  const visibleCharacters = useMemo(() => {
    if (activeGroupId === "all") return characters
    return characters.filter((character) => character.group_id === activeGroupId)
  }, [characters, activeGroupId])

  const countForGroup = (groupId: CharacterGroupFilter) =>
    groupId === "all"
      ? characters.length
      : characters.filter((character) => character.group_id === groupId).length

  const dropOnGroup = (event: DragEvent, groupId: CharacterGroupFilter) => {
    event.preventDefault()
    event.stopPropagation()
    const characterId = readDraggedCharacter(event)
    if (!characterId) return
    // Dropping onto All removes the character from its custom group.
    void onMoveCharacter(characterId, groupId === "all" ? null : groupId)
  }

  const handleCreateGroup = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const name = newGroupName.trim()
    if (!name) return
    setGroupError(null)
    try {
      await onCreateGroup(name)
      setNewGroupName("")
      setAddingGroup(false)
    } catch (error) {
      setGroupError(error instanceof Error ? error.message : "Unable to create group.")
    }
  }

  const handleDeleteGroup = async (groupId: string, groupName: string) => {
    const confirmed = window.confirm(`Delete the group "${groupName}"? Its characters will remain in All.`)
    if (!confirmed) return

    setGroupError(null)
    try {
      await onDeleteGroup(groupId)
    } catch (error) {
      setGroupError(error instanceof Error ? error.message : "Unable to delete group.")
    }
  }

  return (
    <>
      <button
        type="button"
        className={`character-sidebar-backdrop${open ? " is-open" : ""}`}
        aria-label="Close character selector"
        tabIndex={open ? 0 : -1}
        onClick={onClose}
      />
      <aside className={`character-sidebar${open ? " is-open" : ""}`} aria-hidden={!open}>
        <div className="character-sidebar-header">
          <div>
            <span className="character-sidebar-eyebrow">{""}</span>
            <h2>Characters</h2>
          </div>
        </div>

        <div className="character-roster-tabs" role="tablist" aria-label="Character groups">
          <button
            type="button"
            role="tab"
            aria-selected={activeGroupId === "all"}
            className={activeGroupId === "all" ? "is-active" : ""}
            onClick={() => onSelectGroup("all")}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => dropOnGroup(event, "all")}
            title="Drop a character here to remove it from its group"
          >
            All <small>{countForGroup("all")}</small>
          </button>
          {groups.map((group) => (
            <div className="character-roster-group-tab" key={group.id} role="presentation">
              <button
                type="button"
                role="tab"
                aria-selected={activeGroupId === group.id}
                className={activeGroupId === group.id ? "is-active" : ""}
                onClick={() => onSelectGroup(group.id)}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => dropOnGroup(event, group.id)}
                title={`Drop a character here to move it to ${group.name}`}
              >
                {group.name} <small>{countForGroup(group.id)}</small>
              </button>
              <button
                type="button"
                className="character-roster-delete-group"
                aria-label={`Delete ${group.name} group`}
                title={`Delete ${group.name}`}
                onClick={() => { void handleDeleteGroup(group.id, group.name) }}
              >
                ×
              </button>
            </div>
          ))}
          <button
            type="button"
            className="character-roster-add-group"
            onClick={() => { setAddingGroup((value) => !value); setGroupError(null) }}
            aria-label="Create character group"
            title="Create group"
          >
            +
          </button>
        </div>

        {addingGroup && (
          <form className="character-roster-new-group" onSubmit={handleCreateGroup}>
            <FormInput
              autoFocus
              value={newGroupName}
              onChange={(event) => setNewGroupName(event.target.value)}
              maxLength={40}
              placeholder="Group name"
              aria-label="New group name"
            />
            <button type="submit" disabled={!newGroupName.trim()}>Add</button>
            <button type="button" onClick={() => { setAddingGroup(false); setNewGroupName("") }}>×</button>
          </form>
        )}
        {groupError && <p className="character-roster-error" role="alert">{groupError}</p>}

        <div
          className="character-sidebar-list"
          onDragOver={(event) => {
            if (activeGroupId !== "all") event.preventDefault()
          }}
          onDrop={(event) => {
            if (activeGroupId === "all") return
            event.preventDefault()
            const characterId = readDraggedCharacter(event)
            if (characterId) void onMoveCharacter(characterId, activeGroupId)
          }}
        >
          {visibleCharacters.length === 0 ? (
            <p className="character-sidebar-empty">
              {activeGroupId === "all" ? "Your characters will appear here." : "No characters in this group. Drag one here to move it."}
            </p>
          ) : (
            visibleCharacters.map((character) => (
              <button
                key={character.id}
                type="button"
                draggable
                className={`character-sidebar-item${selectedCharacterId === character.id ? " is-selected" : ""}`}
                onClick={() => {
                  onSelect(character.id)
                  onClose()
                }}
                onDragStart={(event) => {
                  event.dataTransfer.effectAllowed = "move"
                  event.dataTransfer.setData("text/plain", character.id)
                }}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault()
                  event.stopPropagation()
                  const draggedId = readDraggedCharacter(event)
                  if (draggedId && draggedId !== character.id) {
                    void onMoveCharacter(draggedId, character.group_id ?? null, character.id)
                  }
                }}
                title="Drag to reorder or move this character to another group"
              >
                <span className="character-sidebar-avatar">
                  {character.image_url ? <img src={character.image_url} alt="" /> : <span>{character.name.slice(0, 1).toUpperCase()}</span>}
                </span>
                <span className="character-sidebar-name">{character.name || "Unnamed character"}</span>
                {selectedCharacterId === character.id && <span className="character-sidebar-current" aria-label="Selected">●</span>}
                <span className="character-sidebar-drag-handle" aria-hidden="true">⠿</span>
              </button>
            ))
          )}
        </div>

        <div className="character-sidebar-footer">
          <button type="button" className="character-create-button character-create-button-wide" onClick={onCreateCharacter} disabled={!canCreateCharacter}>
            <span aria-hidden="true">＋</span> Create new character
          </button>
        </div>
      </aside>
    </>
  )
}
