import { useEffect, useMemo, useRef, useState } from "react"
import type {
  Module,
  SkillRestrictionDef,
  StatKey,
  SkillWithModules,
  SkillDraftPayload,
} from "../../../../types/Types"
import {
  BASE_SLOT_COUNT,
  MAX_SKILL_RESTRICTIONS,
} from "../../../../types/core/Skill"
import { useSession } from "../../../../db/useSession"
import { useModuleStore } from "../../../../db/store/ModuleStore"
import { useSkillRestrictionStore } from "../../../../db/store/SkillRestrictionStore"
import { getCreatorIdentity } from "../../../../services/CreatorService"
import { saveSkill } from "../../../../services/SkillService"
import { clearDraftForOrigin } from "../../../../services/DraftService"
import { resolveDraftUserId } from "../../../../services/DraftService"
import SlotGrid, { type GridSlot } from "../../../ui/SlotGrid"
import SlotListView from "../../../ui/SlotListView"
import ModulePickerModal from "../../../ui/ModulePickerModal"
import HoverPopup from "../../../ui/HoverPopup"
import BatteryIcon from "../../../ui/BatteryIcon"
import { PRIMARY_STATS, STAT_LABELS } from "../../Catalog/skills/skillsConfig"
import "../../../styles/SkillEditor.scss"

interface SkillEditorProps {
  /** Load from a published skill. */
  initialData?: SkillWithModules
  /** Load from a draft. Takes precedence over initialData if both provided. */
  draftPayload?: SkillDraftPayload
  /** The skill id when editing a published skill (for draft scoping). `null` for new. */
  originId: string | null
  /** Called after successful save with the persisted skill id. */
  onSaved: (id: string) => void
  /** Called when the editor wants to persist an unsaved draft before unmounting. */
  onDraftSave: (payload: SkillDraftPayload, originId: string | null) => void
  /** Called when the editor finishes a save and its draft should be cleared. */
  onDraftClear: (originId: string | null) => void
}

function RestrictionPill({
  def,
  onRemove,
}: {
  def: SkillRestrictionDef
  onRemove: () => void
}) {
  return (
    <HoverPopup
      content={
        <div>
          <div className="tag-tooltip-title">{def.name}</div>
          <div className="tag-tooltip-body">{def.description}</div>
          <div className="tag-tooltip-hint">
            +{def.slots_bonus} espacio{def.slots_bonus !== 1 ? "s" : ""}
            {def.ep_cost > 0 ? ` · ${def.ep_cost} EP al activar` : ""}
          </div>
        </div>
      }
      maxWidth={300}
    >
      <span className="skill-editor-restriction">
        {def.name}
        <button
          type="button"
          className="skill-editor-restriction-remove"
          onClick={(e) => {
            e.stopPropagation()
            onRemove()
          }}
          aria-label={`Quitar ${def.name}`}
        >
          ×
        </button>
      </span>
    </HoverPopup>
  )
}

export default function SkillEditor({
  initialData,
  draftPayload,
  originId,
  onSaved,
  onDraftSave,
  onDraftClear,
}: SkillEditorProps) {
  const { session } = useSession()
  const identity = useMemo(() => getCreatorIdentity(session), [session])

  // Seed state from draftPayload > initialData > blank
  const seeded = useMemo(() => {
    if (draftPayload) {
      return {
        skillId: draftPayload.skillId,
        name: draftPayload.name,
        description: draftPayload.description,
        statA: draftPayload.statA,
        statB: draftPayload.statB,
        moduleIds: draftPayload.moduleIds,
        restrictionIds: draftPayload.restrictionIds,
      }
    }
    if (initialData) {
      return {
        skillId: initialData.id,
        name: initialData.name,
        description: initialData.description,
        statA: initialData.stat_a,
        statB: initialData.stat_b,
        moduleIds: initialData.modules.map((m) => m?.module_id ?? null),
        restrictionIds: initialData.restriction_ids,
      }
    }
    return {
      skillId: crypto.randomUUID(),
      name: "",
      description: "",
      statA: "mig" as StatKey,
      statB: "dex" as StatKey,
      moduleIds: Array(BASE_SLOT_COUNT).fill(null),
      restrictionIds: [],
    }
  }, [initialData, draftPayload])

  const [skillId] = useState(seeded.skillId)
  const [name, setName] = useState(seeded.name)
  const [description, setDescription] = useState(seeded.description)
  const [statA, setStatA] = useState<StatKey>(seeded.statA)
  const [statB, setStatB] = useState<StatKey>(seeded.statB)
  const [moduleIds, setModuleIds] = useState<(string | null)[]>(
    seeded.moduleIds
  )
  const [restrictionIds, setRestrictionIds] = useState<string[]>(
    seeded.restrictionIds
  )

  const [pickerIndex, setPickerIndex] = useState<number | null>(null)
  const [detailed, setDetailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  const modulesLoaded = useModuleStore((s) => s.loaded)
  const loadModules = useModuleStore((s) => s.load)
  const modulesById = useModuleStore((s) => s.byId)
  const restrictionsLoaded = useSkillRestrictionStore((s) => s.loaded)
  const loadRestrictions = useSkillRestrictionStore((s) => s.load)
  const restrictionById = useSkillRestrictionStore((s) => s.byId)
  const allRestrictions = useSkillRestrictionStore((s) => s.defs)

  useEffect(() => {
    if (!modulesLoaded) loadModules()
    if (!restrictionsLoaded) loadRestrictions()
  }, [modulesLoaded, loadModules, restrictionsLoaded, loadRestrictions])

  const modules: (Module | null)[] = useMemo(
    () => moduleIds.map((id) => (id ? modulesById[id] ?? null : null)),
    [moduleIds, modulesById]
  )

  const totalSlots =
    BASE_SLOT_COUNT +
    restrictionIds.reduce(
      (sum, id) => sum + (restrictionById[id]?.slots_bonus ?? 0),
      0
    )

  useEffect(() => {
    if (!restrictionsLoaded) return
    setModuleIds((prev) => {
      if (prev.length === totalSlots) return prev
      if (prev.length < totalSlots) {
        return [...prev, ...Array(totalSlots - prev.length).fill(null)]
      }
      return prev.slice(0, totalSlots)
    })
  }, [totalSlots, restrictionsLoaded])

  const totalSP = modules.reduce((sum, m) => sum + (m?.tier ?? 0), 0)
  const totalEP = restrictionIds.reduce(
    (sum, id) => sum + (restrictionById[id]?.ep_cost ?? 0),
    0
  )

  const gridSlots: GridSlot[] = useMemo(
    () =>
      modules.map((m, i) =>
        m
          ? {
              id: `draft-slot-${i}`,
              skill_id: skillId,
              module_id: m.id,
              position: i,
              sp_cost: m.tier,
              module: m,
            }
          : null
      ),
    [modules, skillId]
  )

  const availableRestrictions = allRestrictions.filter(
    (r) => !restrictionIds.includes(r.id)
  )
  const canAddRestriction =
    restrictionIds.length < MAX_SKILL_RESTRICTIONS &&
    availableRestrictions.length > 0

  const addRestriction = (id: string) => {
    if (!id) return
    if (restrictionIds.includes(id)) return
    if (restrictionIds.length >= MAX_SKILL_RESTRICTIONS) return
    setRestrictionIds([...restrictionIds, id])
  }

  const removeRestriction = (id: string) => {
    setRestrictionIds(restrictionIds.filter((r) => r !== id))
  }

  const setModuleAt = (index: number, module: Module) => {
    setModuleIds((prev) => {
      const next = [...prev]
      next[index] = module.id
      return next
    })
  }

  const removeModule = (index: number) => {
    setModuleIds((prev) => {
      const next = [...prev]
      next[index] = null
      return next
    })
  }

  const moveModule = (from: number, to: number) => {
    setModuleIds((prev) => {
      const next = [...prev]
      const [moved] = next.splice(from, 1)
      next.splice(to, 0, moved)
      return next
    })
  }

  // Snapshot of current state, serialized for diff comparison
  const stateSnapshot = useMemo(
    () =>
      JSON.stringify({
        name,
        description,
        statA,
        statB,
        moduleIds,
        restrictionIds,
      }),
    [name, description, statA, statB, moduleIds, restrictionIds]
  )

  // What was last persisted (init state, then updated after save)
  const lastPersistedRef = useRef(stateSnapshot)

  // Ref to the latest state so unmount cleanup sees fresh values
  const latestStateRef = useRef<SkillDraftPayload>({
    skillId,
    name,
    description,
    statA,
    statB,
    moduleIds,
    restrictionIds,
  })
  useEffect(() => {
    latestStateRef.current = {
      skillId,
      name,
      description,
      statA,
      statB,
      moduleIds,
      restrictionIds,
    }
  }, [skillId, name, description, statA, statB, moduleIds, restrictionIds])

  // On unmount: persist draft if state diverged and has content
  useEffect(() => {
    return () => {
      const currentSnapshot = JSON.stringify({
        name: latestStateRef.current.name,
        description: latestStateRef.current.description,
        statA: latestStateRef.current.statA,
        statB: latestStateRef.current.statB,
        moduleIds: latestStateRef.current.moduleIds,
        restrictionIds: latestStateRef.current.restrictionIds,
      })
      if (currentSnapshot === lastPersistedRef.current) return

      const payload = latestStateRef.current
      const hasContent =
        payload.name.trim() !== "" ||
        payload.moduleIds.some((id) => id !== null) ||
        payload.restrictionIds.length > 0

      if (!hasContent) {
        // Editor opened blank and closed blank — nothing to draft
        return
      }
      onDraftSave(payload, originId)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleSave = async () => {
    if (!name.trim()) {
      setSaveError("El nombre es obligatorio.")
      return
    }
    if (moduleIds.every((id) => id === null)) {
      setSaveError("Añade al menos un módulo.")
      return
    }

    setSaving(true)
    setSaveError(null)

    try {
      const modulePayload = moduleIds
        .map((mid, i) => {
          if (!mid) return null
          const m = modulesById[mid]
          if (!m) return null
          return {
            id: crypto.randomUUID(),
            module_id: mid,
            position: i,
            sp_cost: m.tier,
          }
        })
        .filter(Boolean) as any[]

      await saveSkill({
        id: skillId,
        created_by: identity.created_by,
        creator_tag: identity.creator_tag,
        name: name.trim(),
        description,
        source: "core",
        stat_a: statA,
        stat_b: statB,
        slots: totalSlots,
        sp_cost: totalSP,
        ep_cost: totalEP,
        modules: modulePayload,
        restrictions: restrictionIds,
      })

      // Clear draft for this origin and update baseline
      await clearDraftForOrigin("skill", resolveDraftUserId(session), originId)
      lastPersistedRef.current = stateSnapshot
      onDraftClear(originId)
      onSaved(skillId)
    } catch (err) {
      console.error("Save failed", err)
      setSaveError("Error al guardar. Inténtalo de nuevo.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="skill-editor">
      <header className="skill-editor-header">
        <input
          type="text"
          className="skill-editor-name"
          placeholder="Nombre del skill"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <span className="skill-editor-cost-pill">{totalSP} SP</span>
      </header>

      {saveError && <div className="skill-editor-error">{saveError}</div>}

      <div className="skill-editor-meta-row">
        <div className="skill-editor-stats">
          <select
            value={statA}
            onChange={(e) => setStatA(e.target.value as StatKey)}
            className="skill-editor-stat-select"
          >
            {PRIMARY_STATS.map((k) => (
              <option key={k} value={k}>
                {STAT_LABELS[k]}
              </option>
            ))}
          </select>
          <span className="skill-editor-plus">+</span>
          <select
            value={statB}
            onChange={(e) => setStatB(e.target.value as StatKey)}
            className="skill-editor-stat-select"
          >
            {PRIMARY_STATS.map((k) => (
              <option key={k} value={k}>
                {STAT_LABELS[k]}
              </option>
            ))}
          </select>
        </div>

        <div className="skill-editor-restrictions">
          {restrictionIds.map((id) => {
            const def = restrictionById[id]
            if (!def) return null
            return (
              <RestrictionPill
                key={id}
                def={def}
                onRemove={() => removeRestriction(id)}
              />
            )
          })}
          {canAddRestriction && (
            <select
              className="skill-editor-stat-select skill-editor-restriction-add"
              value=""
              onChange={(e) => addRestriction(e.target.value)}
            >
              <option value="">+ Restricción</option>
              {availableRestrictions.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          )}
        </div>

        {totalEP > 0 && (
          <div className="skill-editor-ep-chip">
            <BatteryIcon fill={1} size={14} />
            <span>{totalEP} EP</span>
          </div>
        )}
      </div>

      <section className="skill-editor-slots-section">
        <div className="skill-editor-slots-header">
          <span className="skill-editor-row-label">Módulos</span>
          <button
            type="button"
            className="skill-editor-view-toggle"
            onClick={() => setDetailed((v) => !v)}
          >
            {detailed ? "Vista compacta" : "Vista detallada"}
          </button>
        </div>
        {detailed ? (
          <SlotListView slots={gridSlots} />
        ) : (
          <SlotGrid
            slots={gridSlots}
            mode="edit"
            onSlotClick={(i) => setPickerIndex(i)}
            onSlotRemove={removeModule}
            onSlotDrop={moveModule}
          />
        )}
      </section>

      <section className="skill-editor-desc-section">
        <span className="skill-editor-row-label">Descripción</span>
        <textarea
          className="skill-editor-textarea"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Describe tu skill, notas, flavor text…"
          rows={4}
        />
      </section>

      <footer className="skill-editor-footer">
        <button
          type="button"
          className="skill-editor-save"
          onClick={handleSave}
          disabled={saving}
        >
          {saving ? "Saving…" : "Save"}
        </button>
      </footer>

      {pickerIndex !== null && (
        <ModulePickerModal
          onPick={(m) => {
            setModuleAt(pickerIndex, m)
            setPickerIndex(null)
          }}
          onClose={() => setPickerIndex(null)}
        />
      )}
    </div>
  )
}