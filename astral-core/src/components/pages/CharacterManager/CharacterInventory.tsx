import { useCallback, useEffect, useMemo, useState, type DragEvent as ReactDragEvent, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { db } from "../../../db/Dexie"
import { useCharacterStore } from "../../../manager/CharacterStore"
import { useComputedSecondaryStats } from "../../../manager/DerivedStats"
import { fetchItems, fetchUserItems } from "../../../services/ItemService"
import { runSync } from "../../../db/sync/SyncManager"
import type { CharacterItem, Item, ItemType } from "../../../types/Types"
import { useCharacterManagerSearch, getItemTagSlugs } from "./CharacterManagerSearchToolbar"
import CharacterConsumableCrafting from "./CharacterConsumableCrafting"
import ModuleIcon from "../../ui/ModuleIcon"
import RichText from "../../ui/RichText"
import Tag from "../../ui/Tag"
import CatalogModuleIcon from "../../ui/CatalogModuleIcon"
import SlotGrid, { type GridSlot } from "../../ui/SlotGrid"
import BatteryIcon from "../../ui/BatteryIcon"
import ContentDetailModal from "../../ui/ContentDetailModal"
import { useSkillRestrictionStore } from "../../../db/store/SkillRestrictionStore"
import SkillCompactDetailView from "../Catalog/skills/SkillCompactDetailView"
import ItemDetail from "../Catalog/items/ItemDetail"
import CharacterValueStrip from "./CharacterValueStrip"
import "../../styles/CharacterInventory.scss"
import "../../styles/CharacterDragSurfaces.scss"
import "../../styles/PersistedDisclosure.scss"

const TYPE_LABELS: Record<ItemType, string> = { equipment: "Equipment", consumable: "Consumable", component: "Component" }
const TYPE_ORDER: ItemType[] = ["equipment", "consumable", "component"]
type InventoryEntry = { row: CharacterItem; item: Item }
type ExpandedState = Record<string, boolean>

function mergeById<T extends { id: string }>(...lists: T[][]): T[] {
  return [...new Map(lists.flat().map((item) => [item.id, item])).values()]
}
function effectiveItem(entry: InventoryEntry): Item {
  return { ...entry.item, name: entry.row.name_override?.trim() || entry.item.name, description: entry.row.description_override ?? entry.item.description }
}
function nextSortOrder(rows: CharacterItem[]): number {
  return rows.reduce((max, row) => Math.max(max, typeof row.sort_order === "number" && Number.isFinite(row.sort_order) ? row.sort_order : -1), -1) + 1
}

function ItemLinkedContent({ item }: { item: Item }) {
  const effects = item.passive_effects_data ?? []
  const skills = item.skills ?? []
  const modules = item.modules ?? []
  const statModifiers = item.stat_modifiers_data ?? []
  return (
    <div className="character-inventory-item-content" draggable={false}>
      {item.description && <div className="character-inventory-description"><RichText text={item.description} /></div>}
      {effects.length > 0 && <div className="character-inventory-effects">{effects.map((effect) => (
        <div className="character-inventory-effect" key={effect.id}>{effect.title && <strong>{effect.title}</strong>}{effect.description && <RichText text={effect.description} />}</div>
      ))}</div>}
      {statModifiers.length > 0 && <div className="character-inventory-stat-bonuses">
        <strong>Stat bonuses</strong>
        <div>{statModifiers.map((modifier) => <span key={modifier.id}>{modifier.stat.toUpperCase()} {modifier.value > 0 ? "+" : ""}{modifier.value}</span>)}</div>
      </div>}
      {skills.length > 0 && <div className="character-inventory-linked-skills">{skills.map((skill) => <SkillCompactDetailView item={skill} key={skill.id} />)}</div>}
      {item.item_type !== "component" && modules.length > 0 && <div className="character-inventory-linked-modules">
        {modules.map((module) => <span className="character-inventory-module" key={module.id}>{module.icon && <ModuleIcon icon={module.icon} size={22} alt="" tintColor="#ffffff" />}<span>{module.name}</span></span>)}
      </div>}
    </div>
  )
}

function PickerSkillSummary({ skill }: { skill: NonNullable<Item["skills"]>[number] }) {
  const loaded = useSkillRestrictionStore((state) => state.loaded)
  const load = useSkillRestrictionStore((state) => state.load)
  const byId = useSkillRestrictionStore((state) => state.byId)

  useEffect(() => {
    if (!loaded) void load()
  }, [loaded, load])

  const modules = (skill.modules ?? []).map((slot) => slot?.module ?? null).filter((module): module is NonNullable<typeof module> => Boolean(module))
  const restrictions = (skill.restriction_ids ?? []).map((id) => byId[id]?.name ?? id)

  return (
    <div className="character-inventory-picker-skill-summary">
      <strong>{skill.name}</strong>
      {modules.length > 0 && (
        <div className="character-inventory-picker-skill-modules" aria-label="Skill modules">
          {modules.map((module, index) => <CatalogModuleIcon key={`${module.id}-${index}`} module={module} size={20} alt={module.name} />)}
        </div>
      )}
      {restrictions.length > 0 && <span className="character-inventory-picker-skill-restrictions">{restrictions.join(" · ")}</span>}
      {Number(skill.epCost ?? 0) !== 0 && <span className="character-inventory-picker-skill-cost"><BatteryIcon size={13} />{skill.epCost} EP</span>}
    </div>
  )
}

interface InventoryItemCardProps {
  entry: InventoryEntry
  equipped: boolean
  expanded: boolean
  dragging: boolean
  canEquip: boolean
  onToggleExpanded: () => void
  onEquip: () => void
  onUnequip: () => void
  onQuantityChange: (delta: number) => void
  onRemove: () => void
  onSaveOverride: (name: string, description: string) => Promise<boolean>
  onDragStart: (event: ReactDragEvent<HTMLElement>) => void
  onDragOver: (event: ReactDragEvent<HTMLElement>) => void
  onDrop: (event: ReactDragEvent<HTMLElement>) => void
  onDragEnd: () => void
  variant: "inventory" | "slot"
}

function InventoryItemCard({
  entry, equipped, expanded, dragging, canEquip, onToggleExpanded, onEquip, onUnequip,
  onQuantityChange, onRemove, onSaveOverride, onDragStart, onDragOver, onDrop, onDragEnd, variant,
}: InventoryItemCardProps) {
  const { row, item: sourceItem } = entry
  const item = effectiveItem(entry)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [editName, setEditName] = useState(item.name)
  const [editDescription, setEditDescription] = useState(item.description ?? "")
  const isComponent = item.item_type === "component"
  const isStackable = item.item_type !== "equipment"
  const showComponentModules = isComponent && (sourceItem.modules?.length ?? 0) > 0

  useEffect(() => {
    if (!editing) { setEditName(item.name); setEditDescription(item.description ?? "") }
  }, [row.id, row.name_override, row.description_override, sourceItem.name, sourceItem.description, editing, item.name, item.description])

  const saveOverrides = async () => {
    const cleanName = editName.trim()
    if (!cleanName) return
    setSaving(true)
    try {
      const saved = await onSaveOverride(cleanName, editDescription)
      if (saved) setEditing(false)
    } finally { setSaving(false) }
  }

  return (
    <article
      className={`character-inventory-item-card${equipped ? " is-equipped" : ""}${dragging ? " is-dragging" : ""}${variant === "slot" ? " is-slot-card" : ""}`}
      onDragOver={onDragOver}
      onDrop={onDrop}
      title="Drag the blank card space to reorder this item"
    >
      <div className="character-inventory-card-drag-surface" draggable onDragStart={onDragStart} onDragEnd={onDragEnd} aria-hidden="true" />
      <div className="character-inventory-item-interactive" draggable={false}>
        <div className="character-inventory-card-heading">
          {item.icon && <ModuleIcon icon={item.icon} size={30} alt="" />}
          <div className="character-inventory-item-name">
            <strong>{item.name}</strong>
            {equipped && <span>Equipped</span>}
          </div>
          <div className="character-inventory-card-actions">
            {editing && <button type="button" className="character-inventory-icon-action is-remove" onClick={onRemove} aria-label={`Remove ${item.name} from inventory`} title="Remove from inventory">X</button>}
            {equipped ? <button type="button" className="character-inventory-action is-remove" onClick={onUnequip}>Unequip</button>
              : <button type="button" className="character-inventory-action" onClick={onEquip} disabled={!canEquip}>Equip</button>}
            {item.item_type === "equipment" && <>
              <button type="button" className="character-inventory-icon-action" onClick={() => setEditing((current) => !current)} aria-label={`${editing ? "Close editor for" : "Edit"} ${item.name}`} title="Customize this equipment">✎</button>
            </>}
            <button type="button" className="character-inventory-disclosure-toggle" onClick={onToggleExpanded} aria-expanded={expanded} aria-label={`${expanded ? "Collapse" : "Expand"} ${item.name} details`} title={expanded ? "Collapse details" : "Expand details"}>
              <span className={`persisted-disclosure-indicator is-chevron${expanded ? " is-open" : ""}`} aria-hidden="true">⌄</span>
            </button>
          </div>
        </div>

        {showComponentModules && <SlotGrid
          className="character-inventory-component-modules"
          slots={(sourceItem.modules ?? []).map((module, index) => ({
            id: `component-${sourceItem.id}-${module.id}-${index}`,
            skill_id: sourceItem.id,
            module_id: module.id,
            position: index,
            sp_cost: module.tier,
            module,
          })) as GridSlot[]}
          mode="view"
          flat
          colorlessIcons
        />}

        {isStackable && variant === "inventory" && <div className="character-inventory-quantity" aria-label={`Quantity: ${row.quantity}`}>
          <button type="button" onClick={() => onQuantityChange(-1)} aria-label={`Remove one ${item.name}`}>−</button>
          <strong>{row.quantity}</strong>
          <button type="button" onClick={() => onQuantityChange(1)} aria-label={`Add one ${item.name}`}>+</button>
        </div>}

        {editing && item.item_type === "equipment" && <div className="character-inventory-edit-form">
          <label><span>Name</span><input value={editName} onChange={(event) => setEditName(event.target.value)} maxLength={120} /></label>
          <label><span>Description</span><textarea value={editDescription} onChange={(event) => setEditDescription(event.target.value)} rows={3} /></label>
          <div className="character-inventory-edit-actions">
            <button type="button" className="character-inventory-action is-subtle" onClick={() => setEditing(false)} disabled={saving}>Cancel</button>
            <button type="button" className="character-inventory-action" onClick={() => void saveOverrides()} disabled={saving || !editName.trim()}>{saving ? "Saving…" : "Save"}</button>
          </div>
        </div>}

        {expanded && <div className={`character-inventory-expanded-content${isComponent ? " is-component" : ""}`}>
          {isComponent ? item.description ? <div className="character-inventory-description"><RichText text={item.description} /></div> : <p className="character-inventory-no-description">No additional description.</p> : <ItemLinkedContent item={item} />}
        </div>}
      </div>
    </article>
  )
}

function EmptyEquipmentSlot({
  index,
  onClick,
  onDragOver,
  onDrop,
}: {
  index: number
  onClick: () => void
  onDragOver: (event: ReactDragEvent<HTMLButtonElement>) => void
  onDrop: (event: ReactDragEvent<HTMLButtonElement>) => void
}) {
  const [isDragOver, setIsDragOver] = useState(false)

  return (
    <button
      type="button"
      className={`character-inventory-empty-slot${isDragOver ? " is-drag-over" : ""}`}
      onClick={onClick}
      onDragOver={(event) => {
        onDragOver(event)
        setIsDragOver(event.defaultPrevented)
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={(event) => {
        setIsDragOver(false)
        onDrop(event)
      }}
      aria-label={`Choose an inventory item for equipment slot ${index + 1}`}
      title="Drop an inventory item here to equip it, or click to choose"
    >
      <span aria-hidden="true">+</span>
    </button>
  )
}

export default function CharacterInventory() {
  const data = useCharacterStore((state) => state.data)
  const addItem = useCharacterStore((state) => state.addItem)
  const updateItem = useCharacterStore((state) => state.updateItem)
  const computed = useComputedSecondaryStats()
  const [catalogItems, setCatalogItems] = useState<Item[]>([])
  const [loadingItems, setLoadingItems] = useState(true)
  const [pickerType, setPickerType] = useState<ItemType | null>(null)
  const [slotPickerOpen, setSlotPickerOpen] = useState(false)
  const [previewItem, setPreviewItem] = useState<Item | null>(null)
  const [addingItemId, setAddingItemId] = useState<string | null>(null)
  const [addedItemIds, setAddedItemIds] = useState<Set<string>>(() => new Set())
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [expandedById, setExpandedById] = useState<ExpandedState>({})
  const [draggingItemId, setDraggingItemId] = useState<string | null>(null)
  const [craftingOpen, setCraftingOpen] = useState(false)

  const characterId = data?.character.id ?? null
  const ownerId = data?.character.user_id ?? data?.character.created_by ?? null
  const rawEquipmentSlots = Number(computed?.equip ?? 0)
  const equipmentSlots = Number.isFinite(rawEquipmentSlots) ? Math.max(0, Math.floor(rawEquipmentSlots)) : 0

  useEffect(() => {
    let active = true
    setLoadingItems(true)
    void Promise.all([
      fetchItems(),
      ownerId ? fetchUserItems(ownerId).catch((loadError) => { console.warn("Could not load private item definitions", loadError); return [] }) : Promise.resolve([]),
    ]).then(([publicItems, userItems]) => { if (active) setCatalogItems(mergeById(publicItems, userItems)) })
      .catch((loadError) => { console.error("Failed to load inventory item definitions", loadError); if (active) setError("Could not load item definitions. Locally cached inventory remains available.") })
      .finally(() => { if (active) setLoadingItems(false) })
    return () => { active = false }
  }, [ownerId])

  useEffect(() => {
    if (!characterId) return
    let active = true
    setExpandedById({})
    void db.character_inventory_ui_states.where("character_id").equals(characterId).toArray().then((rows) => {
      if (active) setExpandedById(Object.fromEntries(rows.map((row) => [row.character_item_id, row.details_open])))
    }).catch((loadError) => console.warn("Could not load inventory disclosure preferences", loadError))
    return () => { active = false }
  }, [characterId])

  const itemById = useMemo(() => new Map(catalogItems.map((item) => [item.id, item])), [catalogItems])
  const originalIndexById = useMemo(() => new Map((data?.items ?? []).map((row, index) => [row.id, index])), [data?.items])
  const rowsByType = useMemo(() => {
    const grouped: Record<ItemType, InventoryEntry[]> = { equipment: [], consumable: [], component: [] }
    for (const row of data?.items ?? []) {
      if (Number(row.quantity) <= 0) continue
      const item = itemById.get(row.item_id)
      if (item) grouped[item.item_type].push({ row, item })
    }
    for (const type of TYPE_ORDER) grouped[type].sort((a, b) => {
      const aOrder = a.row.sort_order ?? originalIndexById.get(a.row.id) ?? 0
      const bOrder = b.row.sort_order ?? originalIndexById.get(b.row.id) ?? 0
      return aOrder - bOrder || a.row.id.localeCompare(b.row.id)
    })
    return grouped
  }, [data?.items, itemById, originalIndexById])

  const unknownRows = useMemo(() => (data?.items ?? []).filter((row) => Number(row.quantity) > 0 && !itemById.has(row.item_id)), [data?.items, itemById])
  const equippedEntries = useMemo(() => TYPE_ORDER.flatMap((type) => rowsByType[type].filter(({ row }) => row.equipped)), [rowsByType])
  const availableByType = useMemo(() => Object.fromEntries(TYPE_ORDER.map((type) => [type, rowsByType[type].filter(({ row }) => !row.equipped)])) as Record<ItemType, InventoryEntry[]>, [rowsByType])
  const equippedCount = equippedEntries.length
  const canEquipMore = equippedCount < equipmentSlots
  const availableEntries = useMemo(() => TYPE_ORDER.flatMap((type) => availableByType[type]), [availableByType])
  const pickerItems = useMemo(() => pickerType ? catalogItems.filter((item) => item.item_type === pickerType) : [], [catalogItems, pickerType])
  const { toolbar: pickerToolbar, visibleItems: filteredCatalogItems, setSearch: setPickerSearch, setActiveFilters } = useCharacterManagerSearch(pickerItems, `Search ${pickerType ?? "items"}…`)

  const syncChanges = useCallback(() => {
    if (!ownerId) return
    void runSync(ownerId).catch((syncError) => { console.warn("Inventory changes will sync later", syncError); setNotice("Saved locally. Inventory changes will sync when the connection is available.") })
  }, [ownerId])

  const toggleExpanded = useCallback(async (row: CharacterItem, current: boolean) => {
    const next = !current
    setExpandedById((previous) => ({ ...previous, [row.id]: next }))
    if (!characterId) return
    try { await db.character_inventory_ui_states.put({ character_id: characterId, character_item_id: row.id, details_open: next }) }
    catch (saveError) { console.warn("Could not save inventory disclosure preference", saveError) }
  }, [characterId])
  const isExpanded = (rowId: string) => expandedById[rowId] ?? true

  const handleAddItem = async (item: Item): Promise<boolean> => {
    if (!characterId || addingItemId) return false
    setAddingItemId(item.id)
    setError(null)
    setNotice(null)
    try {
      const existingRows = (data?.items ?? []).filter((row) => row.item_id === item.id)
      if (item.item_type === "equipment") {
        // Every click creates a distinct character-owned equipment copy.
        await addItem({ character_id: characterId, item_id: item.id, quantity: 1, equipped: false, sort_order: nextSortOrder(data?.items ?? []) })
      } else {
        const stack = existingRows.find((row) => !row.equipped && Number(row.quantity) > 0)
        if (stack) await updateItem(stack.id, { quantity: Number(stack.quantity) + 1 })
        else {
          const reusable = existingRows.find((row) => Number(row.quantity) <= 0)
          if (reusable) await updateItem(reusable.id, { quantity: 1, equipped: false })
          else await addItem({ character_id: characterId, item_id: item.id, quantity: 1, equipped: false, sort_order: nextSortOrder(data?.items ?? []) })
        }
      }
      setAddedItemIds((previous) => new Set(previous).add(item.id))
      setNotice(`${item.name} added to inventory.`)
      syncChanges()
      return true
    } catch (addError) {
      setError(addError instanceof Error ? addError.message : `Could not add ${item.name} to the inventory.`)
      return false
    } finally { setAddingItemId(null) }
  }

  const handleEquip = async (row: CharacterItem, item: Item) => {
    const equippedNow = (data?.items ?? []).filter((entry) => entry.equipped && Number(entry.quantity) > 0).length
    if (equippedNow >= equipmentSlots) { setError(`All ${equipmentSlots} EQUIP slots are in use. Unequip an item first.`); return }
    setError(null); setNotice(null)
    try {
      if (item.item_type === "equipment") await updateItem(row.id, { quantity: 1, equipped: true })
      else if (item.item_type === "consumable" && Number(row.quantity) > 1) {
        // Exactly one consumable unit moves into the equipped slot.
        await updateItem(row.id, { quantity: Number(row.quantity) - 1 })
        await addItem({ character_id: row.character_id, item_id: row.item_id, quantity: 1, equipped: true, sort_order: nextSortOrder(data?.items ?? []) })
      } else await updateItem(row.id, { quantity: item.item_type === "consumable" ? 1 : row.quantity, equipped: true })
      syncChanges()
    } catch (equipError) { setError(equipError instanceof Error ? equipError.message : "Could not equip this item.") }
  }

  const handleUnequip = async (row: CharacterItem, item: Item) => {
    setError(null); setNotice(null)
    try {
      if (item.item_type === "consumable" || item.item_type === "component") {
        const stack = (data?.items ?? []).find((entry) => entry.id !== row.id && entry.item_id === row.item_id && !entry.equipped && Number(entry.quantity) > 0)
        if (stack) { await updateItem(stack.id, { quantity: Number(stack.quantity) + Number(row.quantity) }); await updateItem(row.id, { quantity: 0, equipped: false }) }
        else await updateItem(row.id, { quantity: item.item_type === "consumable" ? 1 : row.quantity, equipped: false })
      } else await updateItem(row.id, { quantity: 1, equipped: false })
      syncChanges()
    } catch (unequipError) { setError(unequipError instanceof Error ? unequipError.message : "Could not unequip this item.") }
  }

  const handleQuantityChange = async (row: CharacterItem, delta: number) => {
    if (row.equipped) return
    const nextQuantity = Math.max(0, Number(row.quantity) + delta)
    setError(null); setNotice(null)
    try { await updateItem(row.id, { quantity: nextQuantity }); syncChanges() }
    catch (quantityError) { setError(quantityError instanceof Error ? quantityError.message : "Could not update the item quantity.") }
  }

  const handleRemoveEquipment = async (row: CharacterItem) => {
    setError(null)
    try { await updateItem(row.id, { quantity: 0, equipped: false }); syncChanges() }
    catch (removeError) { setError(removeError instanceof Error ? removeError.message : "Could not remove this equipment.") }
  }

  const saveEquipmentOverrides = async (row: CharacterItem, name: string, description: string): Promise<boolean> => {
    try { await updateItem(row.id, { name_override: name, description_override: description }); syncChanges(); return true }
    catch (saveError) { setError(saveError instanceof Error ? saveError.message : "Could not save the custom equipment details."); return false }
  }

  const moveItem = async (sourceId: string, targetId: string, type: ItemType) => {
    if (sourceId === targetId) return
    const currentData = useCharacterStore.getState().data
    if (!currentData) return
    const typeRows = currentData.items.filter((row) => Number(row.quantity) > 0 && itemById.get(row.item_id)?.item_type === type).sort((a, b) => {
      const aOrder = a.sort_order ?? currentData.items.findIndex((entry) => entry.id === a.id)
      const bOrder = b.sort_order ?? currentData.items.findIndex((entry) => entry.id === b.id)
      return aOrder - bOrder || a.id.localeCompare(b.id)
    })
    const from = typeRows.findIndex((row) => row.id === sourceId)
    const to = typeRows.findIndex((row) => row.id === targetId)
    if (from < 0 || to < 0) return
    const [moved] = typeRows.splice(from, 1)
    typeRows.splice(to, 0, moved)
    for (const [index, row] of typeRows.entries()) await updateItem(row.id, { sort_order: index })
    syncChanges()
  }

  const handleItemDragStart = (event: ReactDragEvent<HTMLElement>, row: CharacterItem) => {
    event.dataTransfer.setData("application/x-astral-inventory-item", row.id)
    event.dataTransfer.setData("text/plain", row.id)
    event.dataTransfer.effectAllowed = "move"
    const card = event.currentTarget.closest<HTMLElement>(".character-inventory-item-card")
    if (card) event.dataTransfer.setDragImage(card, card.offsetWidth / 2, Math.min(28, card.offsetHeight / 2))
    setDraggingItemId(row.id)
  }
  const handleItemDragOver = (event: ReactDragEvent<HTMLElement>, row: CharacterItem) => {
    if (!event.dataTransfer.types.includes("application/x-astral-inventory-item")) return
    if (!draggingItemId || draggingItemId === row.id) return
    event.preventDefault()
    event.dataTransfer.dropEffect = "move"
  }

  const handleItemDrop = (event: ReactDragEvent<HTMLElement>, row: CharacterItem, type: ItemType) => {
    event.preventDefault()
    const sourceId = event.dataTransfer.getData("application/x-astral-inventory-item")
    if (sourceId) void moveItem(sourceId, row.id, type)
    setDraggingItemId(null)
  }

  const handleEquipmentSlotDragOver = (event: ReactDragEvent<HTMLButtonElement>) => {
    if (!event.dataTransfer.types.includes("application/x-astral-inventory-item")) return
    event.preventDefault()
    event.dataTransfer.dropEffect = "move"
  }

  const handleEquipmentSlotDrop = (event: ReactDragEvent<HTMLButtonElement>) => {
    event.preventDefault()
    event.stopPropagation()
    const sourceId = event.dataTransfer.getData("application/x-astral-inventory-item")
    setDraggingItemId(null)
    if (!sourceId) return

    const currentData = useCharacterStore.getState().data
    const sourceRow = currentData?.items.find((row) => row.id === sourceId)
    if (!sourceRow || sourceRow.equipped || Number(sourceRow.quantity) <= 0) return

    const sourceItem = itemById.get(sourceRow.item_id)
    if (!sourceItem) return
    void handleEquip(sourceRow, sourceItem)
  }

  const openCatalogPicker = (type: ItemType) => {
    setPickerType(type)
    setPickerSearch("")
    setActiveFilters({})
    setAddedItemIds(new Set())
    setSlotPickerOpen(false)
  }

  const openConsumableCrafting = () => {
    setCraftingOpen(true)
    setPickerType(null)
    setError(null)
  }

  if (!data || !computed) return <p className="character-section-empty">Select a character to open the inventory.</p>

  const makeCardProps = (entry: InventoryEntry, variant: "inventory" | "slot") => ({
    entry,
    equipped: entry.row.equipped,
    expanded: isExpanded(entry.row.id),
    dragging: draggingItemId === entry.row.id,
    canEquip: canEquipMore,
    onToggleExpanded: () => { void toggleExpanded(entry.row, isExpanded(entry.row.id)) },
    onEquip: () => { void handleEquip(entry.row, entry.item) },
    onUnequip: () => { void handleUnequip(entry.row, entry.item) },
    onQuantityChange: (delta: number) => { void handleQuantityChange(entry.row, delta) },
    onRemove: () => { void handleRemoveEquipment(entry.row) },
    onSaveOverride: (name: string, description: string) => saveEquipmentOverrides(entry.row, name, description),
    onDragStart: (event: ReactDragEvent<HTMLElement>) => handleItemDragStart(event, entry.row),
    onDragOver: (event: ReactDragEvent<HTMLElement>) => handleItemDragOver(event, entry.row),
    onDrop: (event: ReactDragEvent<HTMLElement>) => handleItemDrop(event, entry.row, entry.item.item_type),
    onDragEnd: () => setDraggingItemId(null),
    variant,
  })

  const equippedSorted = [...equippedEntries].sort((a, b) => (a.row.sort_order ?? originalIndexById.get(a.row.id) ?? 0) - (b.row.sort_order ?? originalIndexById.get(b.row.id) ?? 0))

  return (
    <div className="character-inventory-page">
      <header className="character-inventory-header">
        <div></div>
        <CharacterValueStrip entries={[{ label: "EQUIP", value: `${equippedCount}/${equipmentSlots}` }]} ariaLabel="Equipped items and available equipment slots" />
      </header>
      {error && <p className="character-inventory-message is-error" role="alert">{error}</p>}
      {notice && <p className="character-inventory-message" role="status">{notice}</p>}
      {loadingItems && <p className="character-inventory-empty">Loading item catalogue…</p>}

      <section className="character-inventory-section character-inventory-equipped-section">
        <header className="character-inventory-section-heading"><h3>Equipped</h3><span>{equippedCount}/{equipmentSlots}</span></header>
        {equipmentSlots > 0 ? <div className="character-inventory-equipped-grid">
          {Array.from({ length: equipmentSlots }, (_, index) => {
            const entry = equippedSorted[index]
            return entry
              ? <InventoryItemCard key={entry.row.id} {...makeCardProps(entry, "slot")} />
              : <EmptyEquipmentSlot
                  key={`empty-${index}`}
                  index={index}
                  onClick={() => setSlotPickerOpen(true)}
                  onDragOver={handleEquipmentSlotDragOver}
                  onDrop={handleEquipmentSlotDrop}
                />
          })}
        </div> : <p className="character-inventory-empty">This character currently has no EQUIP slots.</p>}
        {equippedSorted.length > equipmentSlots && <div className="character-inventory-overflow">
          <strong>Over capacity</strong><span>{equippedSorted.length - equipmentSlots} equipped item(s) exceed the current EQUIP limit. Unequip items to clear these.</span>
          <div className="character-inventory-equipped-grid">{equippedSorted.slice(equipmentSlots).map((entry) => <InventoryItemCard key={entry.row.id} {...makeCardProps(entry, "slot")} />)}</div>
        </div>}
      </section>

      <InventoryCategory type="equipment" rows={availableByType.equipment} renderCard={(entry) => <InventoryItemCard key={entry.row.id} {...makeCardProps(entry, "inventory")} />} onAdd={() => openCatalogPicker("equipment")} />
      <InventoryCategory type="consumable" rows={availableByType.consumable} renderCard={(entry) => <InventoryItemCard key={entry.row.id} {...makeCardProps(entry, "inventory")} />} onCraft={openConsumableCrafting} onAdd={() => openCatalogPicker("consumable")} />
      <InventoryCategory type="component" rows={availableByType.component} renderCard={(entry) => <InventoryItemCard key={entry.row.id} {...makeCardProps(entry, "inventory")} />} onAdd={() => openCatalogPicker("component")} />

      {unknownRows.some((row) => !row.equipped) && <section className="character-inventory-section">
        <header className="character-inventory-section-heading"><h3>Unavailable item data</h3><span>{unknownRows.filter((row) => !row.equipped).length} row(s)</span></header>
        {unknownRows.filter((row) => !row.equipped).map((row) => <div className="character-inventory-unknown" key={row.id}>Item definition not found · {row.item_id}</div>)}
      </section>}

      {slotPickerOpen && createPortal(
        <div className="character-inventory-picker-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSlotPickerOpen(false) }}>
          <section className="character-inventory-picker character-inventory-slot-picker" role="dialog" aria-modal="true" aria-labelledby="character-inventory-slot-picker-title">
            <header className="character-inventory-picker-header"><div><span className="character-section-eyebrow">Owned inventory</span><h2 id="character-inventory-slot-picker-title">Choose an item to equip</h2></div><button type="button" className="character-inventory-picker-close" onClick={() => setSlotPickerOpen(false)} aria-label="Close item selection">×</button></header>
            <div className="character-inventory-picker-list character-inventory-owned-picker-list">
              {availableEntries.length === 0 ? <p className="character-inventory-empty">There are no unequipped items in this inventory yet.</p> : availableEntries.map(({ row, item }) => (
                <button type="button" className="character-inventory-owned-picker-row" key={row.id} onClick={() => { setSlotPickerOpen(false); void handleEquip(row, item) }}>
                  {item.icon && <ModuleIcon icon={item.icon} size={30} alt="" />}
                  <span><strong>{effectiveItem({ row, item }).name}</strong></span>
                  <span className="character-inventory-select-label">Select</span>
                </button>
              ))}
            </div>
            <footer className="character-inventory-picker-footer"><button type="button" onClick={() => setSlotPickerOpen(false)}>Close</button></footer>
          </section>
        </div>, document.body,
      )}

      {pickerType && createPortal(
        <div className="character-inventory-picker-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setPickerType(null) }}>
          <section className="character-inventory-picker" role="dialog" aria-modal="true" aria-labelledby="character-inventory-picker-title">
            <header className="character-inventory-picker-header"><div><span className="character-section-eyebrow">Item catalogue</span><h2 id="character-inventory-picker-title">Add {TYPE_LABELS[pickerType].toLowerCase()}</h2></div><button type="button" className="character-inventory-picker-close" onClick={() => setPickerType(null)} aria-label="Close item picker">×</button></header>
            <div className="character-inventory-search-toolbar">{pickerToolbar}</div>
            <div className="character-inventory-picker-list">
                {filteredCatalogItems.length === 0 ? <p className="character-inventory-empty">No matching items were found.</p> : filteredCatalogItems.map((item) => {
                  const isAdding = addingItemId === item.id
                  const added = addedItemIds.has(item.id)
                  const preview = item.description || item.passive_effects_data?.[0]?.description || (item.modules?.length ? `${item.modules.length} linked module(s)` : "No additional details")
                  return <article className="character-inventory-picker-item" key={item.id} tabIndex={0} aria-label={`Preview ${item.name}`} onClick={() => setPreviewItem(item)} onKeyDown={(event) => { if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); setPreviewItem(item) } }}>
                    <div className="character-inventory-picker-item-heading">
                      {item.icon && <ModuleIcon icon={item.icon} size={30} alt="" />}
                      <div><strong>{item.name}</strong><span>{TYPE_LABELS[item.item_type]}</span></div>
                      <button type="button" onClick={(event) => { event.stopPropagation(); void handleAddItem(item) }} disabled={Boolean(addingItemId)}>{isAdding ? "Adding…" : added ? "Added ✓" : "Add"}</button>
                    </div>
                    <div className="character-inventory-picker-tags">{getItemTagSlugs(item).map((slug) => <Tag key={slug} slug={slug} nonInteractive />)}</div>
                    {(Number(item.rp_cost ?? 0) > 0 || Number(item.rp_merit ?? 0) > 0) && <div className="character-inventory-rp-values">
                      {Number(item.rp_merit ?? 0) > 0 && <span>RP Merit: {item.rp_merit}</span>}
                      {Number(item.rp_cost ?? 0) > 0 && <span>RP Cost: {item.rp_cost}</span>}
                    </div>}
                    {preview && <div className="character-inventory-picker-description"><RichText text={preview} /></div>}
                    {(item.passive_effects_data?.length ?? 0) > 0 && <small>{item.passive_effects_data!.length} passive effect(s)</small>}
                    {(item.stat_modifiers_data?.length ?? 0) > 0 && <small>{item.stat_modifiers_data!.length} stat bonus(es)</small>}
                    {(item.skills?.length ?? 0) > 0 && <div className="character-inventory-picker-skills">{item.skills!.map((skill) => <PickerSkillSummary key={skill.id} skill={skill} />)}</div>}
                    {(item.modules?.length ?? 0) > 0 && <small>{item.modules!.length} module(s)</small>}
                  </article>
                })}
            </div>
            <footer className="character-inventory-picker-footer"><span>{filteredCatalogItems.length} {TYPE_LABELS[pickerType].toLowerCase()} available</span><button type="button" onClick={() => setPickerType(null)}>Done</button></footer>
          </section>
        </div>, document.body,
      )}

      {craftingOpen && characterId && <CharacterConsumableCrafting
        characterId={characterId}
        components={availableByType.component}
        recipes={catalogItems.filter((item) => item.item_type === "consumable")}
        onClose={() => setCraftingOpen(false)}
        onSaved={(item) => {
          setCatalogItems((current) => mergeById(current, [item]))
          setCraftingOpen(false)
          setError(null)
          setNotice(`${item.name} created and added to inventory.`)
          syncChanges()
        }}
      />}

      <ContentDetailModal item={previewItem} DetailView={ItemDetail} onClose={() => setPreviewItem(null)} />
    </div>
  )
}

function InventoryCategory({ type, rows, renderCard, onAdd, onCraft }: {
  type: ItemType
  rows: InventoryEntry[]
  renderCard: (entry: InventoryEntry) => ReactNode
  onAdd?: () => void
  onCraft?: () => void
}) {
  return <section className={`character-inventory-section character-inventory-${type}-section`}>
    <header className="character-inventory-section-heading">
      <h3>{TYPE_LABELS[type]}</h3>
      {(onAdd || onCraft) ? <div className="character-inventory-section-actions">
        {onCraft && <button type="button" className="character-inventory-craft-button" onClick={onCraft}>Craft consumable</button>}
        {onAdd && <button type="button" className="character-inventory-add-button" onClick={onAdd}>＋ Add {TYPE_LABELS[type].toLowerCase()}</button>}
      </div> : <span>{rows.length} item(s)</span>}
    </header>
    {rows.length === 0 ? <p className="character-inventory-empty">No {TYPE_LABELS[type].toLowerCase()} in inventory.</p> : <div className={`character-inventory-list is-${type}`}>{rows.map((entry) => renderCard(entry))}</div>}
  </section>
}
