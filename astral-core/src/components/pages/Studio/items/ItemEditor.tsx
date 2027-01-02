import { useEffect, useMemo, useRef, useState } from "react"
import type {
  Item,
  ItemDraftPayload,
  ItemPassiveEffect,
  ItemStatModifier,
  ItemType,
  Module,
  SkillWithModules,
  StatKey,
} from "../../../../types/Types"
import { useSession } from "../../../../db/useSession"
import { useAdminModeStore } from "../../../../db/store/AdminModeStore"
import { useModuleStore } from "../../../../db/store/ModuleStore"
import { getCreatorIdentity } from "../../../../services/CreatorService"
import { saveItem, deleteItem } from "../../../../services/ItemService"
import { fetchAllSkillsFull } from "../../../../services/SkillService"
import { resolveItemModuleVariant } from "../../../../services/moduleVariants"
import { resolveDraftUserId, clearDraftForOrigin } from "../../../../services/DraftService"
import IconUploader from "../../../ui/IconUploader"
import RichTextEditor from "../../../ui/RichTextEditor"
import SlotGrid, { type GridSlot } from "../../../ui/SlotGrid"
import ModulePickerModal from "../../../ui/ModulePickerModal"
import ItemSkillPickerModal from "./ItemSkillPickerModal"
import SkillCompactDetailView from "../../Catalog/skills/SkillCompactDetailView"
import "../../../styles/ItemEditor.scss"
import "../../../styles/ItemEditorActiveSkillActions.scss"
import "../../../styles/ItemCostFields.scss"
import "../../../styles/ItemModuleSlots.scss"

interface ItemEditorProps {
  initialData?: Item
  draftPayload?: ItemDraftPayload
  defaultType: ItemType
  originId: string | null
  onSaved: (id: string) => void
  onDeleted: (id: string) => void
  onDraftSave: (payload: ItemDraftPayload, originId: string | null) => void
  onDraftClear: (originId: string | null) => void
}

const ITEM_STAT_OPTIONS: { value: StatKey; label: string }[] = [
  { value: "mig", label: "MIG dice" },
  { value: "dex", label: "DEX dice" },
  { value: "wlp", label: "WLP dice" },
  { value: "int", label: "INT dice" },
  { value: "stl", label: "STL dice" },
  { value: "hp", label: "HP" },
  { value: "ep", label: "EP" },
  { value: "df", label: "DF" },
  { value: "dm", label: "DM" },
  { value: "impr", label: "IMPR" },
  { value: "mov", label: "MOV" },
  { value: "atk", label: "ATK" },
  { value: "dmg", label: "DMG" },
  { value: "equip", label: "EQUIP" },
  { value: "jobs", label: "JOBS" },
]

function normalizeEffects(effects: unknown): ItemPassiveEffect[] {
  if (!Array.isArray(effects)) return []
  return effects.map((effect: any, index) => ({
    id: String(effect?.id ?? `passive-${index}`),
    title: String(effect?.title ?? ""),
    description: String(effect?.description ?? ""),
  }))
}

function normalizeStatModifiers(modifiers: unknown): ItemStatModifier[] {
  if (!Array.isArray(modifiers)) return []
  return modifiers.flatMap((modifier: any, index) => {
    const stat = ITEM_STAT_OPTIONS.find((option) => option.value === modifier?.stat)?.value
    const value = Number(modifier?.value)
    if (!stat || !Number.isFinite(value) || value === 0) return []
    return [{ id: String(modifier?.id ?? `stat-${index}`), stat, value }]
  })
}

function numericInputText(value: unknown): string {
  const parsed = Number(value ?? 0)
  return Number.isFinite(parsed) && parsed > 0 ? String(parsed) : ""
}

function sanitizeNonNegativeDecimal(value: string): string {
  const cleaned = value.replace(/[^0-9.]/g, "")
  const [whole, ...decimalParts] = cleaned.split(".")
  return decimalParts.length > 0 ? `${whole}.${decimalParts.join("")}` : whole
}

function numericInputValue(value: string): number {
  if (!value.trim() || value === ".") return 0
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0
}

export default function ItemEditor({
  initialData, draftPayload, defaultType, originId, onSaved, onDeleted, onDraftSave, onDraftClear,
}: ItemEditorProps) {
  const { session } = useSession()
  const adminMode = useAdminModeStore((state) => state.adminMode)
  const identity = useMemo(() => getCreatorIdentity(session, adminMode), [session, adminMode])
  const userId = resolveDraftUserId(session)

  const seeded = useMemo(() => {
    if (draftPayload) {
      return {
        itemId: draftPayload.itemId ?? crypto.randomUUID(),
        name: draftPayload.name ?? "",
        description: draftPayload.description ?? "",
        itemType: draftPayload.itemType ?? defaultType,
        icon: draftPayload.icon ?? "",
        rpCost: numericInputText(draftPayload.rpCost),
        rpMerit: numericInputText(draftPayload.rpMerit),
        passiveEffects: normalizeEffects(draftPayload.passiveEffects),
        statModifiers: normalizeStatModifiers(draftPayload.statModifiers),
        skillIds: Array.isArray(draftPayload.skillIds) ? draftPayload.skillIds : [],
        moduleIds: Array.isArray(draftPayload.moduleIds) ? draftPayload.moduleIds : [],
        isPublished: draftPayload.isPublished ?? true,
      }
    }
    if (initialData) {
      return {
        itemId: initialData.id,
        name: initialData.name ?? "",
        description: initialData.description ?? "",
        itemType: initialData.item_type ?? defaultType,
        icon: initialData.icon ?? "",
        rpCost: numericInputText(initialData.rp_cost),
        rpMerit: numericInputText(initialData.rp_merit),
        passiveEffects: normalizeEffects(initialData.passive_effects_data),
        statModifiers: normalizeStatModifiers(initialData.stat_modifiers_data),
        skillIds: initialData.skill_ids ?? (initialData.skill_id ? [initialData.skill_id] : []),
        moduleIds: initialData.module_ids ?? [],
        isPublished: initialData.status !== "hidden",
      }
    }
    return {
      itemId: crypto.randomUUID(), name: "", description: "", itemType: defaultType, icon: "",
      rpCost: "", rpMerit: "",
      passiveEffects: [] as ItemPassiveEffect[], statModifiers: [] as ItemStatModifier[],
      skillIds: [] as string[], moduleIds: [] as string[], isPublished: true,
    }
  }, [initialData, draftPayload, defaultType])

  const [itemId] = useState(seeded.itemId)
  const [name, setName] = useState(seeded.name)
  const [description, setDescription] = useState(seeded.description)
  const [itemType] = useState<ItemType>(seeded.itemType)
  const draftOriginId = originId ?? `new:${itemType}`
  const [icon, setIcon] = useState(seeded.icon)
  const [rpCost, setRpCost] = useState<string>(seeded.rpCost)
  const [rpMerit, setRpMerit] = useState<string>(seeded.rpMerit)
  const [passiveEffects, setPassiveEffects] = useState<ItemPassiveEffect[]>(seeded.passiveEffects)
  const [statModifiers, setStatModifiers] = useState<ItemStatModifier[]>(seeded.statModifiers)
  const [skillIds, setSkillIds] = useState<string[]>(seeded.skillIds)
  const [moduleIds, setModuleIds] = useState<string[]>(seeded.moduleIds)
  const [isPublished, setIsPublished] = useState(seeded.isPublished)

  const [modulePickerIndex, setModulePickerIndex] = useState<number | null>(null)
  const [showSkillPicker, setShowSkillPicker] = useState(false)
  const [skillsById, setSkillsById] = useState<Record<string, SkillWithModules>>({})
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const modulesLoaded = useModuleStore((state) => state.loaded)
  const loadModules = useModuleStore((state) => state.load)
  const modulesById = useModuleStore((state) => state.byId)

  useEffect(() => { if (!modulesLoaded) void loadModules() }, [modulesLoaded, loadModules])
  useEffect(() => {
    let cancelled = false
    fetchAllSkillsFull().then((skills) => {
      if (cancelled) return
      setSkillsById(Object.fromEntries(skills.map((skill) => [skill.id, skill])))
    }).catch((err) => console.error("Failed to load item skills", err))
    return () => { cancelled = true }
  }, [])

  const gridSlots: GridSlot[] = useMemo(() => {
    const slots: GridSlot[] = moduleIds.map((id, index) => {
      const module = modulesById[id]
      const effectiveModule = module && itemType === "component" ? resolveItemModuleVariant(module) : module
      return effectiveModule ? { id: `item-${itemId}-${index}`, skill_id: itemId, module_id: id, position: index, sp_cost: effectiveModule.tier, module: effectiveModule } : null
    })
    slots.push(null)
    return slots
  }, [itemId, itemType, moduleIds, modulesById])

  const rpCostValue = numericInputValue(rpCost)
  const rpMeritValue = numericInputValue(rpMerit)
  const stateSnapshot = useMemo(() => JSON.stringify({
    name, description, itemType, icon, rpCost: rpCostValue, rpMerit: rpMeritValue,
    passiveEffects, statModifiers, skillIds, moduleIds, isPublished,
  }), [name, description, itemType, icon, rpCostValue, rpMeritValue, passiveEffects, statModifiers, skillIds, moduleIds, isPublished])

  const lastPersistedRef = useRef(stateSnapshot)
  const latestStateRef = useRef<ItemDraftPayload>({
    itemId, name, description, itemType, icon, rpCost: rpCostValue, rpMerit: rpMeritValue,
    passiveEffects, statModifiers, skillIds, moduleIds, isPublished,
  })
  useEffect(() => {
    latestStateRef.current = {
      itemId, name, description, itemType, icon, rpCost: rpCostValue, rpMerit: rpMeritValue,
      passiveEffects, statModifiers, skillIds, moduleIds, isPublished,
    }
  }, [itemId, name, description, itemType, icon, rpCostValue, rpMeritValue, passiveEffects, statModifiers, skillIds, moduleIds, isPublished])
  useEffect(() => () => {
    const payload = latestStateRef.current
    const currentSnapshot = JSON.stringify({
      name: payload.name, description: payload.description, itemType: payload.itemType, icon: payload.icon,
      rpCost: payload.rpCost, rpMerit: payload.rpMerit, passiveEffects: payload.passiveEffects,
      statModifiers: payload.statModifiers, skillIds: payload.skillIds, moduleIds: payload.moduleIds, isPublished: payload.isPublished,
    })
    if (currentSnapshot === lastPersistedRef.current) return
    const hasContent = payload.name.trim() !== "" || payload.description.trim() !== "" || payload.icon !== "" ||
      Number(payload.rpCost ?? 0) > 0 || Number(payload.rpMerit ?? 0) > 0 ||
      payload.passiveEffects.length > 0 || payload.statModifiers.length > 0 || payload.skillIds.length > 0 || payload.moduleIds.length > 0
    if (hasContent) onDraftSave(payload, draftOriginId)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const addPassiveEffect = () => setPassiveEffects((current) => [...current, { id: crypto.randomUUID(), title: "", description: "" }])
  const updatePassiveEffect = (id: string, patch: Partial<Pick<ItemPassiveEffect, "title" | "description">>) => setPassiveEffects((current) => current.map((effect) => effect.id === id ? { ...effect, ...patch } : effect))
  const removePassiveEffect = (id: string) => setPassiveEffects((current) => current.filter((effect) => effect.id !== id))

  const addStatModifier = () => {
    const available = ITEM_STAT_OPTIONS.find((option) => !statModifiers.some((entry) => entry.stat === option.value))
    if (!available) return
    setStatModifiers((current) => [...current, { id: crypto.randomUUID(), stat: available.value, value: 1 }])
  }
  const updateStatModifier = (id: string, patch: Partial<Pick<ItemStatModifier, "stat" | "value">>) => setStatModifiers((current) => current.map((entry) => entry.id === id ? { ...entry, ...patch } : entry))
  const removeStatModifier = (id: string) => setStatModifiers((current) => current.filter((entry) => entry.id !== id))

  const addModuleAt = (index: number, module: Module) => {
    setModuleIds((current) => {
      const next = [...current]
      if (index >= next.length) next.push(module.id)
      else next[index] = module.id
      return next
    })
    setModulePickerIndex(null)
  }
  const removeModuleAt = (index: number) => setModuleIds((current) => current.filter((_, currentIndex) => currentIndex !== index))

  const handleSave = async () => {
    if (!name.trim()) { setError("El nombre es obligatorio."); return }
    if (!Number.isFinite(rpCostValue) || !Number.isFinite(rpMeritValue)) { setError("RP Merit and RP Cost must be valid non-negative numbers."); return }
    setSaving(true)
    setError(null)
    try {
      await saveItem({
        id: itemId,
        created_by: identity.created_by,
        creator_tag: identity.creator_tag,
        name: name.trim(),
        description,
        item_type: itemType,
        icon,
        rp_cost: rpCostValue,
        rp_merit: rpMeritValue,
        passive_effects_data: itemType === "equipment" ? passiveEffects : [],
        stat_modifiers_data: itemType === "equipment" ? statModifiers.filter((entry) => Number.isFinite(entry.value) && entry.value !== 0) : [],
        skill_ids: itemType === "equipment" || itemType === "consumable" ? skillIds : [],
        module_ids: itemType === "component" ? moduleIds : [],
        status: isPublished ? "active" : "hidden",
      })
      await clearDraftForOrigin("item", userId, draftOriginId)
      lastPersistedRef.current = stateSnapshot
      onDraftClear(draftOriginId)
      onSaved(itemId)
    } catch (err) {
      console.error("Item save failed", err)
      setError(err instanceof Error ? err.message : "Item save failed. Check the item relation tables.")
    } finally { setSaving(false) }
  }

  const handleDelete = async () => {
    try { await deleteItem(itemId); onDeleted(itemId) }
    catch (err) { console.error("Item delete failed", err); setError("Error al eliminar el item.") }
  }

  return (
    <div className="item-editor">
      <header className="item-editor-header">
        <IconUploader value={icon} onChange={setIcon} size={64} />
        <div className="item-editor-title-fields">
          <span className="item-editor-type-label">{itemType === "equipment" ? "Equipment" : itemType === "consumable" ? "Consumable" : "Component"}</span>
          <input type="text" className="item-editor-name" placeholder="Item name" value={name} onChange={(event) => setName(event.target.value)} />
        </div>
      </header>

      {error && <div className="item-editor-error">{error}</div>}

      {itemType === "equipment" && (
        <>
          <section className="item-editor-section">
            <div className="item-editor-section-header">
              <span className="item-editor-label">Passive effects</span>
              <div className="item-editor-section-actions">
                <button type="button" className="item-editor-add-btn" onClick={addPassiveEffect}>+ Add passive effect</button>
                <button type="button" className="item-editor-add-btn" onClick={addStatModifier} disabled={statModifiers.length >= ITEM_STAT_OPTIONS.length}>+ Add stat</button>
              </div>
            </div>
            {passiveEffects.length === 0 && statModifiers.length === 0 ? <div className="item-editor-empty">No passive effects added.</div> : <>
              {passiveEffects.length > 0 && <div className="item-editor-passive-list">{passiveEffects.map((effect) => (
                <div className="item-editor-passive-row" key={effect.id}>
                  <input type="text" className="item-editor-passive-title" placeholder="Effect title" value={effect.title} onChange={(event) => updatePassiveEffect(effect.id, { title: event.target.value })} />
                  <div className="item-editor-passive-description"><RichTextEditor value={effect.description} onChange={(value) => updatePassiveEffect(effect.id, { description: value })} placeholder="Describe this passive effect…" minHeight={56} /></div>
                  <button type="button" className="item-editor-remove-btn" onClick={() => removePassiveEffect(effect.id)} aria-label="Remove passive effect" title="Remove passive effect">×</button>
                </div>
              ))}</div>}
              {statModifiers.length > 0 && <div className="item-editor-stat-modifier-list">{statModifiers.map((modifier) => (
                <div className="item-editor-stat-modifier-row" key={modifier.id}>
                  <select aria-label="Equipment stat" value={modifier.stat} onChange={(event) => updateStatModifier(modifier.id, { stat: event.target.value as StatKey })}>
                    {ITEM_STAT_OPTIONS.map((option) => <option key={option.value} value={option.value} disabled={statModifiers.some((entry) => entry.id !== modifier.id && entry.stat === option.value)}>{option.label}</option>)}
                  </select>
                  <input aria-label={`${modifier.stat.toUpperCase()} bonus`} type="number" step="1" value={modifier.value} onChange={(event) => updateStatModifier(modifier.id, { value: Number(event.target.value) })} />
                  <button type="button" className="item-editor-remove-btn" onClick={() => removeStatModifier(modifier.id)} aria-label={`Remove ${modifier.stat.toUpperCase()} bonus`}>×</button>
                </div>
              ))}</div>}
            </>}
          </section>
        </>
      )}

      {(itemType === "equipment" || itemType === "consumable") && (
        <section className="item-editor-section">
          <div className="item-editor-section-header"><span className="item-editor-label">Active effects</span><button type="button" className="item-editor-add-btn" onClick={() => setShowSkillPicker(true)}>+ Add skills</button></div>
          {skillIds.length === 0 ? <div className="item-editor-empty">No active skills linked.</div> : <div className="item-editor-linked-list">{skillIds.map((id) => {
            const skill = skillsById[id]
            const removeButton = <button
              type="button"
              className="item-editor-remove-btn"
              onClick={() => setSkillIds((current) => current.filter((skillId) => skillId !== id))}
              aria-label={`Remove ${skill?.name ?? "skill"}`}
              title={`Remove ${skill?.name ?? "skill"}`}
            >×</button>
            return <div key={id} className="item-editor-linked-skill">
              {skill ? (
                <SkillCompactDetailView item={skill} headerAction={removeButton} />
              ) : (
                <div className="item-editor-missing-skill">
                  <div className="item-editor-missing-skill-header"><strong>Unavailable skill</strong>{removeButton}</div>
                  <span>This linked skill is no longer published or could not be loaded.</span>
                </div>
              )}
            </div>
          })}</div>}
        </section>
      )}

      {itemType === "component" && (
        <section className="item-editor-section">
          <div className="item-editor-section-header"><span className="item-editor-label">Modules</span><button type="button" className="item-editor-add-btn" onClick={() => setModulePickerIndex(moduleIds.length)}>+ Add module</button></div>
          <div className="item-editor-component-slots"><SlotGrid slots={gridSlots} mode="edit" colorlessIcons colorlessRangeGroups onSlotClick={(index) => setModulePickerIndex(index)} onSlotRemove={removeModuleAt} /></div>
        </section>
      )}

      <section className="item-editor-description-section">
        <span className="item-editor-label">Description</span>
        <RichTextEditor value={description} onChange={setDescription} placeholder="Describe the item…" minHeight={110} />
      </section>

      <section className="item-editor-section item-editor-rp-section">
        <div className="item-editor-section-header"><span className="item-editor-label">RP Merit and Cost</span></div>
        <div className="item-editor-rp-fields">
          <label><span>RP Merit</span><input type="text" inputMode="decimal" pattern="[0-9]*[.]?[0-9]*" value={rpMerit} onChange={(event) => setRpMerit(sanitizeNonNegativeDecimal(event.target.value))} /></label>
          <label><span>RP Cost</span><input type="text" inputMode="decimal" pattern="[0-9]*[.]?[0-9]*" value={rpCost} onChange={(event) => setRpCost(sanitizeNonNegativeDecimal(event.target.value))} /></label>
        </div>
        <p className="item-editor-rp-help">RP Cost is the amount of RP paid to buy the item. Merit is the reputation required to claim it without paying. These values are informational only.</p>
      </section>




      <footer className="item-editor-footer">
        <label className="item-editor-publish"><input type="checkbox" checked={isPublished} onChange={(event) => setIsPublished(event.target.checked)} /><span>Publish in catalog</span></label>
        {initialData && <button type="button" className="item-editor-delete" onClick={() => setConfirmDelete(true)}>Delete</button>}
        <button type="button" className="item-editor-save" onClick={handleSave} disabled={saving}>{saving ? "Saving…" : "Save"}</button>
      </footer>

      {modulePickerIndex !== null && <ModulePickerModal selectedIds={moduleIds} onPick={(module) => addModuleAt(modulePickerIndex, module)} onClose={() => setModulePickerIndex(null)} sortMode="catalog" colorlessIcons variantTypeFilter="item-only" />}
      {showSkillPicker && <ItemSkillPickerModal selectedIds={skillIds} userId={userId} onChange={setSkillIds} onSkillCreated={(skill) => setSkillsById((current) => ({ ...current, [skill.id]: skill }))} onClose={() => setShowSkillPicker(false)} />}
      {confirmDelete && <div className="item-editor-confirm-backdrop"><div className="item-editor-confirm">
        <p>Delete “{name}”?</p>
        <div className="item-editor-confirm-actions"><button type="button" onClick={() => setConfirmDelete(false)}>Cancel</button><button type="button" className="is-danger" onClick={handleDelete}>Delete</button></div>
      </div></div>}
    </div>
  )
}
