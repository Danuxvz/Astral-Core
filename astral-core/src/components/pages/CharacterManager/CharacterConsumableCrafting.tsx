import { useEffect, useMemo, useState } from "react"
import { createPortal } from "react-dom"
import type { CharacterItem, Item, Module, StatKey } from "../../../types/Types"
import { BASE_SLOT_COUNT } from "../../../types/core/Skill"
import { useCharacterStore } from "../../../manager/CharacterStore"
import { useModuleStore } from "../../../db/store/ModuleStore"
import { useSession } from "../../../db/useSession"
import { getCreatorIdentity } from "../../../services/CreatorService"
import { saveItem, deleteItem } from "../../../services/ItemService"
import { saveSkill, deleteSkill } from "../../../services/SkillService"
import { supabase } from "../../../db/Supabase"
import { getSkillModuleEpCost, getSkillStatRequirements } from "../../../services/skillModuleRules"
import { resolveModuleVariant } from "../../../services/moduleVariants"
import ModulePickerModal from "../../ui/ModulePickerModal"
import SlotGrid, { type GridSlot } from "../../ui/SlotGrid"
import CatalogModuleIcon from "../../ui/CatalogModuleIcon"
import "../../styles/CharacterConsumableCrafting.scss"

type InventoryEntry = { row: CharacterItem; item: Item }
type ComponentUnit = { key: string; row: CharacterItem; item: Item }

interface CharacterConsumableCraftingProps {
  characterId: string
  components: InventoryEntry[]
  recipes: Item[]
  onClose: () => void
  onSaved: (item: Item) => void
}

const RECIPE_TAGS = ["consumable", "item_req"]

function nextSortOrder(rows: CharacterItem[]): number {
  return rows.reduce((max, row) => Math.max(
    max,
    typeof row.sort_order === "number" && Number.isFinite(row.sort_order) ? row.sort_order : -1,
  ), -1) + 1
}

function moduleAtOrigin(module: Module): Module {
  return resolveModuleVariant(module, module.origin_catalog_id ?? null)
}

export default function CharacterConsumableCrafting({
  characterId, components, recipes, onClose, onSaved,
}: CharacterConsumableCraftingProps) {
  const addCharacterItem = useCharacterStore((state) => state.addItem)
  const updateCharacterItem = useCharacterStore((state) => state.updateItem)
  const modulesById = useModuleStore((state) => state.byId)
  const modulesLoaded = useModuleStore((state) => state.loaded)
  const loadModules = useModuleStore((state) => state.load)
  const { session, loading: sessionLoading } = useSession()

  const [activeRecipe, setActiveRecipe] = useState<Item | null>(null)
  const [showRecipeSearch, setShowRecipeSearch] = useState(false)
  const [recipeSearch, setRecipeSearch] = useState("")
  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  const [slots, setSlots] = useState<(Module | null)[]>(() => Array(BASE_SLOT_COUNT).fill(null))
  const [selectedComponentKeys, setSelectedComponentKeys] = useState<string[]>([])
  const [pickerIndex, setPickerIndex] = useState<number | null>(null)
  const [publishRecipe, setPublishRecipe] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => { if (!modulesLoaded) void loadModules() }, [modulesLoaded, loadModules])

  const componentUnits = useMemo<ComponentUnit[]>(() => components.flatMap(({ row, item }) =>
    Array.from({ length: Math.max(0, Math.floor(Number(row.quantity) || 0)) }, (_, index) => ({
      key: `${row.id}:${index}`, row, item,
    }))), [components])

  const moduleCountsById = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const { row, item } of components) {
      const quantity = Math.max(0, Math.floor(Number(row.quantity) || 0))
      for (const module of item.modules ?? []) counts[module.id] = (counts[module.id] ?? 0) + quantity
    }
    return counts
  }, [components])

  const availableModules = useMemo(() => {
    const candidates = Object.keys(moduleCountsById).map((id) =>
      modulesById[id] ?? components.flatMap((entry) => entry.item.modules ?? []).find((module) => module.id === id),
    )
    return [...new Map(candidates.filter((module): module is Module => Boolean(module)).map((module) => [module.id, module])).values()]
      .map(moduleAtOrigin)
      .sort((a, b) => a.tier - b.tier || a.name.localeCompare(b.name))
  }, [moduleCountsById, modulesById, components])

  useEffect(() => {
    if (!activeRecipe || !modulesLoaded) return
    const recipeSkill = activeRecipe.skills?.[0]
    const nextSlots = Array.from({ length: Math.max(BASE_SLOT_COUNT, recipeSkill?.slots ?? 0) }, (_, index) => {
      const savedSlot = recipeSkill?.modules?.[index]
      if (!savedSlot) return null
      const moduleId = savedSlot.module_id ?? savedSlot.module?.id
      const base = moduleId ? modulesById[moduleId] : savedSlot.module
      return base ? moduleAtOrigin(base) : null
    })
    setName(activeRecipe.name)
    setDescription(activeRecipe.description ?? "")
    setSlots(nextSlots)

    const picked = new Set<string>()
    const supplied: Record<string, number> = {}
    const requiredSeen: Record<string, number> = {}
    for (const module of nextSlots) {
      if (!module) continue
      requiredSeen[module.id] = (requiredSeen[module.id] ?? 0) + 1
      if ((supplied[module.id] ?? 0) >= requiredSeen[module.id]) continue
      const candidate = componentUnits.find((unit) =>
        !picked.has(unit.key) && (unit.item.modules ?? []).some((entry) => entry.id === module.id),
      )
      if (candidate) {
        picked.add(candidate.key)
        for (const entry of candidate.item.modules ?? []) supplied[entry.id] = (supplied[entry.id] ?? 0) + 1
      }
    }
    setSelectedComponentKeys([...picked])
  }, [activeRecipe, modulesLoaded, modulesById, componentUnits])

  const selectedUnits = useMemo(() => {
    const selected = new Set(selectedComponentKeys)
    return componentUnits.filter((unit) => selected.has(unit.key))
  }, [componentUnits, selectedComponentKeys])

  const suppliedCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const unit of selectedUnits) for (const module of unit.item.modules ?? []) counts[module.id] = (counts[module.id] ?? 0) + 1
    return counts
  }, [selectedUnits])

  const missingSlotIndexes = useMemo(() => {
    const seen: Record<string, number> = {}
    return slots.flatMap((module, index) => {
      if (!module) return []
      seen[module.id] = (seen[module.id] ?? 0) + 1
      return seen[module.id] > (suppliedCounts[module.id] ?? 0) ? [index] : []
    })
  }, [slots, suppliedCounts])

  const filteredRecipes = useMemo(() => {
    const query = recipeSearch.trim().toLocaleLowerCase()
    return recipes
      .filter((item) => {
        if (!query) return true
        return [item.name, item.description ?? "", ...(item.tags ?? [])].join(" ").toLocaleLowerCase().includes(query)
      })
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [recipes, recipeSearch])

  const startNewConsumable = () => {
    setActiveRecipe(null)
    setName("")
    setDescription("")
    setSlots(Array(BASE_SLOT_COUNT).fill(null))
    setSelectedComponentKeys([])
    setPublishRecipe(false)
    setRecipeSearch("")
    setShowRecipeSearch(false)
    setError(null)
  }

  const chooseRecipe = (item: Item) => {
    setActiveRecipe(item)
    setShowRecipeSearch(false)
    setRecipeSearch("")
    setError(null)
  }

  const usedModuleIndexesByComponent = useMemo(() => {
    const remaining: Record<string, number> = {}
    for (const module of slots) if (module) remaining[module.id] = (remaining[module.id] ?? 0) + 1
    const used = new Map<string, Set<number>>()
    for (const unit of selectedUnits) {
      const indexes = new Set<number>()
      ;(unit.item.modules ?? []).forEach((module, index) => {
        if ((remaining[module.id] ?? 0) <= 0) return
        remaining[module.id] -= 1
        indexes.add(index)
      })
      used.set(unit.key, indexes)
    }
    return used
  }, [selectedUnits, slots])

  const consumedUnits = useMemo(() => selectedUnits.filter((unit) =>
    (usedModuleIndexesByComponent.get(unit.key)?.size ?? 0) > 0,
  ), [selectedUnits, usedModuleIndexesByComponent])

  const gridSlots: GridSlot[] = slots.map((module, index) => module ? ({
    id: `crafted-consumable-slot-${index}-${module.id}`,
    skill_id: "crafted-consumable",
    module_id: module.id,
    position: index,
    sp_cost: module.tier,
    catalog_id: module.source_catalog_id ?? module.origin_catalog_id ?? null,
    module,
  }) : null)

  const usedByRow = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const unit of selectedUnits) counts[unit.row.id] = (counts[unit.row.id] ?? 0) + 1
    return counts
  }, [selectedUnits])

  const addComponent = (rowId: string) => {
    const selected = new Set(selectedComponentKeys)
    const candidate = componentUnits.find((unit) => unit.row.id === rowId && !selected.has(unit.key))
    if (candidate) setSelectedComponentKeys((current) => [...current, candidate.key])
  }

  const pickModule = (module: Module) => {
    if (pickerIndex === null) return
    const nextSlots = [...slots]
    nextSlots[pickerIndex] = moduleAtOrigin(module)
    setSlots(nextSlots)

    const required = nextSlots.filter((entry) => entry?.id === module.id).length
    const alreadySelected = selectedUnits.reduce((sum, unit) =>
      sum + (unit.item.modules ?? []).filter((entry) => entry.id === module.id).length, 0)
    if (alreadySelected < required) {
      const selected = new Set(selectedComponentKeys)
      const candidate = componentUnits.find((unit) =>
        !selected.has(unit.key) && (unit.item.modules ?? []).some((entry) => entry.id === module.id),
      )
      if (candidate) setSelectedComponentKeys((current) => current.includes(candidate.key) ? current : [...current, candidate.key])
    }
    setPickerIndex(null)
  }

  const handleCreate = async () => {
    if (saving) return
    const selectedModules = slots.filter((module): module is Module => Boolean(module))
    if (!name.trim()) { setError("Name your consumable before creating it."); return }
    if (selectedModules.length === 0) { setError("Add at least one module to the consumable skill."); return }
    if (missingSlotIndexes.length > 0) { setError("Add enough components to cover every module in the skill."); return }
    if (!session?.user?.id) { setError("Your account session is not ready. Sign in again and retry."); return }

    setSaving(true)
    setError(null)
    const skillId = crypto.randomUUID()
    const itemId = crypto.randomUUID()
    let skillAttempted = false
    let itemAttempted = false
    const originalQuantities = new Map<string, number>()
    try {
      const identity = getCreatorIdentity(session, false)
      const creatorId = identity.created_by === "anonymous" ? session.user.id : identity.created_by
      const stats = getSkillStatRequirements(slots)
      const epCost = Math.round(getSkillModuleEpCost(slots) * 100) / 100
      const skillTags = publishRecipe ? RECIPE_TAGS : []

      skillAttempted = true
      await saveSkill({
        id: skillId,
        created_by: creatorId,
        creator_tag: identity.creator_tag,
        name: name.trim(),
        description: description.trim(),
        source: "item",
        stat_a: (stats[0] ?? "mig") as StatKey,
        stat_b: (stats[1] ?? "dex") as StatKey,
        slots: slots.length,
        sp_cost: 0,
        ep_cost: epCost,
        modules: slots.flatMap((module, position) => module ? [{
          id: crypto.randomUUID(),
          module_id: module.id,
          position,
          sp_cost: module.tier,
          catalog_id: module.origin_catalog_id ?? module.source_catalog_id ?? null,
        }] : []),
        restrictions: [],
        status: publishRecipe ? "active" : "hidden",
      })
      if (publishRecipe) {
        const { error: skillTagError } = await supabase.from("skills").update({ tags: RECIPE_TAGS }).eq("id", skillId)
        if (skillTagError) throw skillTagError
      }

      itemAttempted = true
      await saveItem({
        id: itemId,
        created_by: creatorId,
        creator_tag: identity.creator_tag,
        name: name.trim(),
        description: description.trim(),
        item_type: "consumable",
        icon: selectedModules[0]?.icon ?? "",
        rp_cost: Number(activeRecipe?.rp_cost ?? 0),
        rp_merit: Number(activeRecipe?.rp_merit ?? 0),
        passive_effects_data: [],
        stat_modifiers_data: [],
        skill_ids: [skillId],
        module_ids: [],
        status: publishRecipe ? "active" : "hidden",
      })
      if (publishRecipe) {
        const { error: itemTagError } = await supabase.from("items").update({ tags: RECIPE_TAGS }).eq("id", itemId)
        if (itemTagError) throw itemTagError
      }

      const latest = useCharacterStore.getState().data
      const latestItems = latest?.items ?? []
      const usedCounts: Record<string, number> = {}
      for (const unit of consumedUnits) usedCounts[unit.row.id] = (usedCounts[unit.row.id] ?? 0) + 1
      for (const [rowId, count] of Object.entries(usedCounts)) {
        const currentRow = latestItems.find((row) => row.id === rowId)
        if (!currentRow) throw new Error("A selected component is no longer in this inventory. Reopen crafting and try again.")
        const nextQuantity = Number(currentRow.quantity) - count
        if (nextQuantity < 0) throw new Error("The component quantity changed while crafting. Reopen crafting and try again.")
        originalQuantities.set(rowId, Number(currentRow.quantity))
        await updateCharacterItem(rowId, { quantity: nextQuantity, equipped: false })
      }

      const currentItems = useCharacterStore.getState().data?.items ?? []
      await addCharacterItem({
        character_id: characterId,
        item_id: itemId,
        quantity: 1,
        equipped: false,
        sort_order: nextSortOrder(currentItems),
      })

      const createdSkill = {
        id: skillId,
        created_by: creatorId,
        creator_tag: identity.creator_tag ?? undefined,
        name: name.trim(),
        description: description.trim(),
        contentType: "skill" as const,
        source: "item" as const,
        stat_a: (stats[0] ?? "mig") as StatKey,
        stat_b: (stats[1] ?? "dex") as StatKey,
        slots: slots.length,
        spCost: 0,
        epCost,
        tags: skillTags,
        restriction_ids: [],
        modules: gridSlots.map((slot) => slot ? { ...slot, skill_id: skillId } : null) as any,
        status: publishRecipe ? "active" as const : "hidden" as const,
      }
      const createdItem: Item = {
        id: itemId,
        created_by: creatorId,
        creator_tag: identity.creator_tag ?? undefined,
        name: name.trim(),
        description: description.trim(),
        contentType: "item",
        item_type: "consumable",
        icon: selectedModules[0]?.icon ?? "",
        rp_cost: Number(activeRecipe?.rp_cost ?? 0),
        rp_merit: Number(activeRecipe?.rp_merit ?? 0),
        tags: publishRecipe ? RECIPE_TAGS : [],
        status: publishRecipe ? "active" : "hidden",
        skill_ids: [skillId],
        skills: [createdSkill as any],
        passive_effects_data: [],
        stat_modifiers_data: [],
        module_ids: [],
        modules: [],
      }
      onSaved(createdItem)
    } catch (createError) {
      for (const [rowId, quantity] of originalQuantities) {
        try { await updateCharacterItem(rowId, { quantity, equipped: false }) }
        catch (restoreError) { console.error("Could not restore a component after a failed consumable craft", rowId, restoreError) }
      }
      if (itemAttempted) {
        try { await deleteItem(itemId) } catch (cleanupError) { console.warn("Could not clean up a partially created consumable item", cleanupError) }
      }
      if (skillAttempted) {
        try { await deleteSkill(skillId) } catch (cleanupError) { console.warn("Could not clean up a partially created consumable skill", cleanupError) }
      }
      setError(createError instanceof Error ? createError.message : "The consumable could not be created.")
    } finally { setSaving(false) }
  }

  const selectedModuleIds = slots.flatMap((module) => module ? [module.id] : [])
  const ready = Boolean(name.trim()) && selectedModuleIds.length > 0 && missingSlotIndexes.length === 0 && consumedUnits.length > 0

  return createPortal(
    <div className="character-consumable-crafting-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose() }}>
      <section className="character-consumable-crafting" role="dialog" aria-modal="true" aria-labelledby="character-consumable-crafting-title">
        <header className="character-consumable-crafting-header">
          <div><span className="character-section-eyebrow">Create using components</span><h2 id="character-consumable-crafting-title">{showRecipeSearch ? "Search Recipes" : activeRecipe ? `Using recipe: ${activeRecipe.name}` : "New consumable"}</h2></div>
          <div className="character-consumable-crafting-header-actions">
            {showRecipeSearch
              ? <button type="button" className="character-consumable-crafting-search-recipes" onClick={startNewConsumable}>Create new item</button>
              : <button type="button" className="character-consumable-crafting-search-recipes" onClick={() => setShowRecipeSearch(true)}>Search Recipes</button>}
            <button type="button" className="character-inventory-picker-close" onClick={onClose} disabled={saving} aria-label="Close consumable creator">×</button>
          </div>
        </header>

        {showRecipeSearch ? <section className="character-consumable-crafting-recipe-browser">
          <label><span>Search recipes</span><input value={recipeSearch} onChange={(event) => setRecipeSearch(event.target.value)} placeholder="Search consumables…" autoFocus /></label>
          <div className="character-consumable-crafting-recipe-list">
            {filteredRecipes.length === 0 ? <p className="character-consumable-crafting-empty">No consumable recipes found.</p> : filteredRecipes.map((item) => (
              <article className="character-consumable-crafting-recipe" key={item.id}>
                <div><strong>{item.name}</strong>{item.description && <p>{item.description}</p>}
                  {(Number(item.rp_cost ?? 0) > 0 || Number(item.rp_merit ?? 0) > 0) && <small>{Number(item.rp_merit ?? 0) > 0 ? `RP Merit: ${item.rp_merit}` : ""}{Number(item.rp_merit ?? 0) > 0 && Number(item.rp_cost ?? 0) > 0 ? " · " : ""}{Number(item.rp_cost ?? 0) > 0 ? `RP Cost: ${item.rp_cost}` : ""}</small>}
                </div>
                <button type="button" onClick={() => chooseRecipe(item)}>Use recipe</button>
              </article>
            ))}
          </div>
          <button type="button" className="character-consumable-crafting-cancel" onClick={startNewConsumable}>Back to new item</button>
        </section> : <>
        <div className="character-consumable-crafting-top">
          <label><span>Name</span><input value={name} onChange={(event) => setName(event.target.value)} maxLength={120} placeholder="Consumable name" /></label>
          <label><span>Description</span><textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={3} placeholder="Describe this consumable" /></label>
        </div>

        {error && <p className="character-inventory-message is-error" role="alert">{error}</p>}

        <div className="character-consumable-crafting-columns">
          <section className="character-consumable-crafting-panel character-consumable-crafting-skill">
            <h3>Consumable skill</h3>
            <p>Choose the modules that define this consumable.</p>
            <SlotGrid
              className="character-consumable-crafting-grid"
              slots={gridSlots}
              mode="edit"
              onSlotClick={(index) => setPickerIndex(index)}
              onSlotRemove={(index) => setSlots((current) => current.map((module, slotIndex) => slotIndex === index ? null : module))}
              warningIndices={missingSlotIndexes}
            />
            {slots.some(Boolean) && <div className={`character-consumable-crafting-requirement${missingSlotIndexes.length ? " is-missing" : " is-ready"}`}>
              {missingSlotIndexes.length ? `${missingSlotIndexes.length} module slot(s) still need components.` : "All module requirements are covered."}
            </div>}
          </section>

          <section className="character-consumable-crafting-panel character-consumable-crafting-components">
            <h3>Components being used</h3>
            {selectedUnits.length === 0 ? <p className="character-consumable-crafting-empty">Select modules or add components from your inventory.</p> : <div className="character-consumable-crafting-used-list">
              {selectedUnits.map((unit) => {
                const usedIndexes = usedModuleIndexesByComponent.get(unit.key) ?? new Set<number>()
                return <article className="character-consumable-crafting-component" key={unit.key}>
                  <div className="character-consumable-crafting-component-heading"><strong>{unit.item.name}</strong><span>{usedIndexes.size > 0 ? "Used × 1" : "Not consumed"}</span><button type="button" onClick={() => setSelectedComponentKeys((current) => current.filter((key) => key !== unit.key))} aria-label={`Remove ${unit.item.name}`} title="Remove component">×</button></div>
                  <div className="character-consumable-crafting-component-modules">
                    {(unit.item.modules ?? []).map((entry, index) => {
                      const base = modulesById[entry.id] ?? entry
                      const display = moduleAtOrigin(base)
                      return <span className={`character-consumable-crafting-component-module${usedIndexes.has(index) ? " is-used" : ""}`} key={`${unit.key}-${entry.id}-${index}`} title={`${display.name}${usedIndexes.has(index) ? " · Used" : " · Not used"}`}>
                        <CatalogModuleIcon module={display} alt={display.name} size={23} />
                      </span>
                    })}
                  </div>
                </article>
              })}
            </div>}

            <div className="character-consumable-crafting-available">
              <h4>Add components</h4>
              {components.length === 0 ? <p className="character-consumable-crafting-empty">No components are available in this inventory.</p> : components.map(({ row, item }) => {
                const remaining = Math.max(0, Math.floor(Number(row.quantity) || 0) - (usedByRow[row.id] ?? 0))
                return <div className="character-consumable-crafting-available-row" key={row.id}>
                  <span><strong>{item.name}</strong><small>× {remaining} available</small></span>
                  <button type="button" onClick={() => addComponent(row.id)} disabled={remaining <= 0} aria-label={`Add ${item.name}`}>＋</button>
                </div>
              })}
            </div>
          </section>
        </div>

        <footer className="character-consumable-crafting-footer">
          <label className="character-consumable-crafting-publish"><input type="checkbox" checked={publishRecipe} onChange={(event) => setPublishRecipe(event.target.checked)} /><span>Make recipe public</span></label>
          <div><button type="button" className="character-consumable-crafting-cancel" onClick={onClose} disabled={saving}>Cancel</button><button type="button" onClick={() => void handleCreate()} disabled={saving || !ready || sessionLoading || !session?.user?.id}>{saving ? "Creating…" : "Create consumable"}</button></div>
        </footer>
        </>}
      </section>

      {!showRecipeSearch && pickerIndex !== null && <ModulePickerModal
        onPick={pickModule}
        onClose={() => setPickerIndex(null)}
        selectedIds={selectedModuleIds}
        sortMode="core"
        availableModules={availableModules}
        ownedModuleIds={availableModules.map((module) => module.id)}
        availabilityCountsByModule={moduleCountsById}
        fixedOriginVariant
        stackOnTop
      />}
    </div>,
    document.body,
  )
}
