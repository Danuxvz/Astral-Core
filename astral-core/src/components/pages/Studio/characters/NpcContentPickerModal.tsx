import { useEffect, useMemo, useState } from "react"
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
import "../../../styles/PublishedCharacters.scss"

export type NpcPickerKind = "perks" | "skills" | "equipment"

type PickerEntry = {
  id: string
  name: string
  description?: string | null
  tags?: string[] | null
  created_at?: string | null
  updated_at?: string | null
  tier?: number | string | null
  astral_core_id?: string | null
  astral_core_name?: string | null
  modules?: unknown
  skills?: unknown[]
  kind: NpcPickerKind
  perk?: Perk
  skill?: SkillWithModules
  item?: Item
}

interface Props {
  kind: NpcPickerKind
  perks: Perk[]
  skills: SkillWithModules[]
  equipment: Item[]
  consumables: Item[]
  selectedIdsByKind: Record<NpcPickerKind, string[]>
  onToggle: (kind: NpcPickerKind, id: string) => void
  onClose: () => void
}

function contentDates(value: unknown): Pick<PickerEntry, "created_at" | "updated_at"> {
  const row = value as { created_at?: string | null; updated_at?: string | null }
  return { created_at: row.created_at ?? null, updated_at: row.updated_at ?? null }
}

// Match Skill Studio's Tier ordering: a skill's tier is the lowest-tier
// linked module, not its name or the highest module in the skill.
function skillSortTier(skill: SkillWithModules): number | null {
  const tiers = skill.modules
    .filter((slot) => Boolean(slot?.module))
    .map((slot) => Number(slot.module.tier))
    .filter((tier) => Number.isFinite(tier))
  return tiers.length ? Math.min(...tiers) : null
}

export default function NpcContentPickerModal({
  kind,
  perks,
  skills,
  equipment,
  consumables,
  selectedIdsByKind,
  onToggle,
  onClose,
}: Props) {
  const [activeKind] = useState<NpcPickerKind>(kind)
  const [activeEquipmentTab, setActiveEquipmentTab] = useState<"equipment" | "consumables">("equipment")

  const entries = useMemo<PickerEntry[]>(() => {
    if (activeKind === "perks") {
      return perks.map((perk) => ({
        id: perk.id,
        name: perk.name,
        description: perk.description,
        tags: perk.tags,
        tier: perk.tier,
        astral_core_id: perk.astral_core_id ?? null,
        ...contentDates(perk),
        kind: activeKind,
        perk,
      }))
    }

    if (activeKind === "skills") {
      return skills.map((skill) => ({
        id: skill.id,
        name: skill.name,
        description: skill.description,
        tags: skill.tags,
        tier: skillSortTier(skill),
        modules: skill.modules,
        ...contentDates(skill),
        kind: activeKind,
        skill,
      }))
    }

    const itemRows = activeEquipmentTab === "equipment" ? equipment : consumables
    return itemRows.map((item) => ({
      id: item.id,
      name: item.name,
      description: item.description,
      tags: item.tags,
      skills: item.skills,
      modules: item.modules,
      ...contentDates(item),
      kind: activeKind,
      item,
    }))
  }, [activeKind, activeEquipmentTab, perks, skills, equipment, consumables])

  const searchPlaceholder = activeKind === "equipment" && activeEquipmentTab === "consumables" ? "Search consumables…" : `Search ${activeKind}…`
  const { toolbar, visibleItems } = useCharacterManagerSearch(entries, searchPlaceholder)
  const [focusedId, setFocusedId] = useState<string | null>(entries[0]?.id ?? null)
  const selected = visibleItems.find((entry) => entry.id === focusedId) ?? visibleItems[0] ?? null
  const selectedIds = selectedIdsByKind[activeKind]
  const selectedCount = Object.values(selectedIdsByKind).reduce((total, ids) => total + ids.length, 0)
  const equipmentSelectedCount = equipment.filter((item) => selectedIdsByKind.equipment.includes(item.id)).length
  const consumableSelectedCount = consumables.filter((item) => selectedIdsByKind.equipment.includes(item.id)).length
  const title = activeKind === "perks" ? "Choose perks" : activeKind === "skills" ? "Choose skills" : activeEquipmentTab === "consumables" ? "Choose consumables" : "Choose equipment"

  useEffect(() => {
    setFocusedId(entries[0]?.id ?? null)
  }, [activeKind, activeEquipmentTab, entries])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose()
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [onClose])

  const activateEntry = (entry: PickerEntry) => {
    setFocusedId(entry.id)
    onToggle(activeKind, entry.id)
  }

  return createPortal(
    <div className="character-skill-template-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="character-skill-template-modal npc-content-picker" role="dialog" aria-modal="true" aria-labelledby="npc-content-picker-title">
        <header className="character-skill-template-header">
          <div>
            <span className="character-section-eyebrow">Character Manager picker</span>
            <h2 id="npc-content-picker-title">{title}</h2>
          </div>
          <button type="button" className="character-skill-modal-close" onClick={onClose} aria-label="Close picker"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3 3 13" /></svg></button>
        </header>

        <div className="character-skill-template-layout">
          <aside className="character-skill-template-list-panel">
            {activeKind === "equipment" && (
              <div className="published-character-tabs npc-content-picker-item-tabs" role="tablist" aria-label="Equipment item type">
                <button type="button" role="tab" aria-selected={activeEquipmentTab === "equipment"} className={activeEquipmentTab === "equipment" ? "is-active" : ""} onClick={() => setActiveEquipmentTab("equipment")}>Equipment <span className="npc-content-picker-tab-count">{equipmentSelectedCount}</span></button>
                <button type="button" role="tab" aria-selected={activeEquipmentTab === "consumables"} className={activeEquipmentTab === "consumables" ? "is-active" : ""} onClick={() => setActiveEquipmentTab("consumables")}>Consumables <span className="npc-content-picker-tab-count">{consumableSelectedCount}</span></button>
              </div>
            )}
            {toolbar}
            <div className="character-skill-template-list">
              {visibleItems.length === 0 ? (
                <p className="character-skills-empty">No matching content found.</p>
              ) : visibleItems.map((entry) => {
                const isAdded = selectedIds.includes(entry.id)
                const isFocused = selected?.id === entry.id
                return (
                  <div className={`character-skill-template-list-item${isFocused ? " is-selected" : ""}`} key={entry.id}>
                    {entry.perk && <PerkItemCard item={entry.perk} selected={isAdded} onClick={() => activateEntry(entry)} />}
                    {entry.skill && <SkillCard item={entry.skill} selected={isAdded} onClick={() => activateEntry(entry)} />}
                    {entry.item && <ItemItemCard item={entry.item} selected={isAdded} onClick={() => activateEntry(entry)} />}
                  </div>
                )
              })}
            </div>
          </aside>

          <main className="character-skill-template-preview-panel">
            {selected?.perk && <PerkDetail item={selected.perk} />}
            {selected?.skill && <SkillDetailView item={selected.skill} />}
            {selected?.item && <ItemDetail item={selected.item} />}
            {!selected && <p className="character-skills-empty">Select content to preview its full details.</p>}
          </main>
        </div>

        <footer className="character-skill-template-footer">
          <span className="npc-content-picker-count">{selectedCount} selected</span>
          <button type="button" className="character-skill-cancel-button" onClick={onClose}>Done</button>
        </footer>
      </section>
    </div>,
    document.body,
  )
}
