import { useMemo, useState } from "react"
import { createPortal } from "react-dom"
import type { Item, Perk, SkillWithModules } from "../../../../types/Types"
import { useCharacterManagerSearch } from "../../CharacterManager/CharacterManagerSearchToolbar"
import PerkItemCard from "../../Catalog/perks/PerkItemCard"
import PerkDetail from "../../Catalog/perks/PerkDetail"
import SkillCard from "../../Catalog/skills/SkillCard"
import SkillDetailView from "../../Catalog/skills/SkillDetailView"
import ItemItemCard from "../../Catalog/items/ItemItemCard"
import ItemDetail from "../../Catalog/items/ItemDetail"
import "../../../styles/CharacterSkills.scss"

export type NpcPickerKind = "perks" | "skills" | "equipment"
type PickerKind = NpcPickerKind
type PickerEntry = {
  id: string
  name: string
  description?: string
  tags?: string[]
  skills?: unknown[]
  kind: PickerKind
  perk?: Perk
  skill?: SkillWithModules
  item?: Item
}

interface Props {
  kind: PickerKind
  perks: Perk[]
  skills: SkillWithModules[]
  equipment: Item[]
  selectedIds: string[]
  onToggle: (id: string) => void
  onClose: () => void
}

export default function NpcContentPickerModal({ kind, perks, skills, equipment, selectedIds, onToggle, onClose }: Props) {
  const entries = useMemo<PickerEntry[]>(() => {
    if (kind === "perks") return perks.map((perk) => ({ id: perk.id, name: perk.name, description: perk.description, tags: perk.tags, kind, perk }))
    if (kind === "skills") return skills.map((skill) => ({ id: skill.id, name: skill.name, description: skill.description, tags: skill.tags, kind, skill }))
    return equipment.map((item) => ({ id: item.id, name: item.name, description: item.description, tags: item.tags, skills: item.skills, kind, item }))
  }, [kind, perks, skills, equipment])
  const { toolbar, visibleItems } = useCharacterManagerSearch(entries, `Search ${kind}…`)
  const [focusedId, setFocusedId] = useState<string | null>(entries[0]?.id ?? null)
  const selected = visibleItems.find((entry) => entry.id === focusedId) ?? visibleItems[0] ?? null
  const title = kind === "perks" ? "Choose perks" : kind === "skills" ? "Choose skills" : "Choose equipment"
  const focus = (entry: PickerEntry) => setFocusedId(entry.id)

  return createPortal(
    <div className="character-skill-template-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="character-skill-template-modal npc-content-picker" role="dialog" aria-modal="true" aria-labelledby="npc-content-picker-title">
        <header className="character-skill-template-header">
          <div><span className="character-section-eyebrow">Character Manager picker</span><h2 id="npc-content-picker-title">{title}</h2></div>
          <button type="button" className="character-skill-modal-close" onClick={onClose} aria-label="Close picker">×</button>
        </header>
        <div className="character-skill-template-layout">
          <aside className="character-skill-template-list-panel">
            {toolbar}
            <div className="character-skill-template-list">
              {visibleItems.length === 0 ? <p className="character-skills-empty">No matching content found.</p> : visibleItems.map((entry) => {
                const isSelected = selectedIds.includes(entry.id)
                const isFocused = selected?.id === entry.id
                return <div className={`character-skill-template-list-item${isFocused ? " is-selected" : ""}`} key={entry.id}>
                  {entry.perk && <PerkItemCard item={entry.perk} selected={isFocused} onClick={() => focus(entry)} />}
                  {entry.skill && <SkillCard item={entry.skill} selected={isFocused} onClick={() => focus(entry)} />}
                  {entry.item && <ItemItemCard item={entry.item} selected={isFocused} onClick={() => focus(entry)} />}
                  <div className="npc-content-picker-list-action">
                    <span>{isSelected ? "Selected" : "Not selected"}</span>
                    <button type="button" onClick={() => onToggle(entry.id)}>{isSelected ? "Remove" : "Add"}</button>
                  </div>
                </div>
              })}
            </div>
          </aside>
          <main className="character-skill-template-preview-panel">
            {selected?.perk && <PerkDetail item={selected.perk} />}
            {selected?.skill && <SkillDetailView item={selected.skill} />}
            {selected?.item && <ItemDetail item={selected.item} />}
            {!selected && <p className="character-skills-empty">Select an entry to preview its full details.</p>}
          </main>
        </div>
        <footer className="character-skill-template-footer">
          <span className="npc-content-picker-count">{selectedIds.length} selected</span>
          <button type="button" className="character-skill-cancel-button" onClick={onClose}>Done</button>
        </footer>
      </section>
    </div>,
    document.body,
  )
}
