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
import { useAdminModeStore } from "../../../../db/store/AdminModeStore"
import { getCreatorIdentity } from "../../../../services/CreatorService"
import { deleteSkill, saveSkill } from "../../../../services/SkillService"
import { clearDraftForOrigin } from "../../../../services/DraftService"
import { resolveDraftUserId } from "../../../../services/DraftService"
import {
	getSkillModuleEpCost,
	getSkillStatRequirements,
} from "../../../../services/skillModuleRules"
import { resolveItemModuleVariant, resolveModuleVariant } from "../../../../services/moduleVariants"
import SlotGrid, { type GridSlot } from "../../../ui/SlotGrid"
import SlotListView from "../../../ui/SlotListView"
import ModulePickerModal from "../../../ui/ModulePickerModal"
import ContentDetailModal from "../../../ui/ContentDetailModal"
import ModuleDetail from "../../Catalog/modules/ModuleDetail"
import HoverPopup from "../../../ui/HoverPopup"
import BatteryIcon from "../../../ui/BatteryIcon"
import SkillTypeIcon from "../../../ui/SkillTypeIcon"
import { PRIMARY_STATS, STAT_LABELS } from "../../Catalog/skills/skillsConfig"
import "../../../styles/SkillEditor.scss"

interface SkillEditorProps {
	initialData?: SkillWithModules
	draftPayload?: SkillDraftPayload
	skillSource?: "core" | "item"
	originId: string | null
	onSaved: (id: string) => void
	onDeleted: (id: string) => void
	onDraftSave: (payload: SkillDraftPayload, originId: string | null) => void
	onDraftClear: (originId: string | null) => void | Promise<void>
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
	skillSource,
	originId,
	onSaved,
	onDeleted,
	onDraftSave,
	onDraftClear,
}: SkillEditorProps) {
	// Item skills are a separate source context, not a real constellation.
	// Preserve the source when an existing skill is reopened in the Creator.
	const effectiveSkillSource = skillSource ?? initialData?.source ?? draftPayload?.source ?? "core"
	// Item is the default only in the explicit Item Studio skill-creation flow.
	// Existing Item-sourced skills opened elsewhere still pick their base constellation.
	const defaultItemVariant = skillSource === "item"
	const { session } = useSession()
	const adminMode = useAdminModeStore((s) => s.adminMode)
	const identity = useMemo(
		() => getCreatorIdentity(session, adminMode),
		[session, adminMode]
	)

	const seeded = useMemo(() => {
		if (draftPayload) {
			return {
				skillId: draftPayload.skillId,
				name: draftPayload.name,
				description: draftPayload.description,
				statA: draftPayload.statA,
				statB: draftPayload.statB,
				moduleIds: draftPayload.moduleIds,
				moduleCatalogIds: draftPayload.moduleCatalogIds ?? draftPayload.moduleIds.map(() => null),
				moduleItemVariants: draftPayload.moduleItemVariants ?? draftPayload.moduleIds.map(() => defaultItemVariant),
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
				moduleCatalogIds: initialData.modules.map((m) => {
					if (!m || m.item_variant) return null
					return m.catalog_id ?? m.module?.source_catalog_id ?? m.module?.origin_catalog_id ?? null
				}),
				moduleItemVariants: initialData.modules.map((m) => Boolean(m?.item_variant)),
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
			moduleCatalogIds: Array(BASE_SLOT_COUNT).fill(null),
			moduleItemVariants: Array(BASE_SLOT_COUNT).fill(defaultItemVariant),
			restrictionIds: [],
		}
	}, [initialData, draftPayload, defaultItemVariant])

	const [skillId] = useState(seeded.skillId)
	const [name, setName] = useState(seeded.name)
	const [description, setDescription] = useState(seeded.description)
	// These remain the editor's manual choices. Module restrictions are applied
	// as derived values so removing a restricted module restores the choices.
	const [statA, setStatA] = useState<StatKey>(seeded.statA)
	const [statB, setStatB] = useState<StatKey>(seeded.statB)
	const [moduleIds, setModuleIds] = useState<(string | null)[]>(seeded.moduleIds)
	const [moduleCatalogIds, setModuleCatalogIds] = useState<(string | null)[]>(seeded.moduleCatalogIds)
	const [moduleItemVariants, setModuleItemVariants] = useState<boolean[]>(seeded.moduleItemVariants)
	const [restrictionIds, setRestrictionIds] = useState<string[]>(seeded.restrictionIds)

	const [pickerIndex, setPickerIndex] = useState<number | null>(null)
	const [selectedModuleIndex, setSelectedModuleIndex] = useState<number | null>(null)
	const [detailed, setDetailed] = useState(false)
	const [saving, setSaving] = useState(false)
	const [deleting, setDeleting] = useState(false)
	const [confirmDelete, setConfirmDelete] = useState(false)
	const [saveError, setSaveError] = useState<string | null>(null)
	const [modulePickError, setModulePickError] = useState<string | null>(null)
	const suppressDraftSaveRef = useRef(false)

	const loadModules = useModuleStore((s) => s.load)
	const modulesById = useModuleStore((s) => s.byId)
	const initialModulesById = useMemo(() => {
		const map: Record<string, Module> = {}
		for (const slot of initialData?.modules ?? []) {
			if (slot?.module) map[slot.module_id] = slot.module
		}
		return map
	}, [initialData])
	const restrictionsLoaded = useSkillRestrictionStore((s) => s.loaded)
	const loadRestrictions = useSkillRestrictionStore((s) => s.load)
	const restrictionById = useSkillRestrictionStore((s) => s.byId)
	const allRestrictions = useSkillRestrictionStore((s) => s.defs)

	useEffect(() => {
		// Refresh cached module metadata so updated EP requirements and tags
		// are reflected in the skill immediately when its editor opens.
		void loadModules(true)
	}, [loadModules])

	useEffect(() => {
		void loadRestrictions(true)
	}, [loadRestrictions])

	const modules: (Module | null)[] = useMemo(
		() =>
			moduleIds.map((id, index) => {
				if (!id) return null
				const base = modulesById[id] ?? initialModulesById[id] ?? null
				if (!base) return null
				return moduleItemVariants[index]
					? resolveItemModuleVariant(base)
					: resolveModuleVariant(base, moduleCatalogIds[index] ?? base.origin_catalog_id ?? null)
			}),
		[moduleIds, moduleCatalogIds, moduleItemVariants, modulesById, initialModulesById]
	)

	const statRequirements = useMemo(
		() => getSkillStatRequirements(modules),
		[modules]
	)
	const effectiveStatA = statRequirements[0] ?? statA
	const effectiveStatB = statRequirements[1] ?? statB

	const totalSlots =
		BASE_SLOT_COUNT +
		restrictionIds.reduce(
			(sum, id) => sum + (restrictionById[id]?.slots_bonus ?? 0),
			0
		)

	useEffect(() => {
		if (!restrictionsLoaded) return
		const resize = (previous: (string | null)[]) => {
			if (previous.length === totalSlots) return previous
			if (previous.length < totalSlots) {
				return [...previous, ...Array(totalSlots - previous.length).fill(null)]
			}
			return previous.slice(0, totalSlots)
		}
		setModuleIds(resize)
		setModuleCatalogIds(resize)
		setModuleItemVariants((previous) => {
			if (previous.length === totalSlots) return previous
			if (previous.length < totalSlots) return [...previous, ...Array(totalSlots - previous.length).fill(defaultItemVariant)]
			return previous.slice(0, totalSlots)
		})
	}, [totalSlots, restrictionsLoaded, defaultItemVariant])

	const totalSP = modules.reduce((sum, m) => sum + (m?.tier ?? 0), 0)
	const restrictionEP = restrictionIds.reduce(
		(sum, id) => sum + (restrictionById[id]?.ep_cost ?? 0),
		0
	)
	const moduleEP = getSkillModuleEpCost(modules)
	const totalEP = Math.round((restrictionEP + moduleEP) * 100) / 100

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
							catalog_id: moduleItemVariants[i] ? null : moduleCatalogIds[i] ?? m.source_catalog_id ?? null,
							item_variant: Boolean(moduleItemVariants[i]),
							module: m,
						}
					: null
			),
		[modules, moduleCatalogIds, moduleItemVariants, skillId]
	)

	const selectedDetailModule = selectedModuleIndex === null
		? null
		: (() => {
				const id = moduleIds[selectedModuleIndex]
				if (!id) return null
				const base = modulesById[id] ?? initialModulesById[id] ?? null
				if (!base) return null
				return moduleItemVariants[selectedModuleIndex]
					? resolveItemModuleVariant(base)
					: { ...base, source_catalog_id: moduleCatalogIds[selectedModuleIndex] ?? base.origin_catalog_id ?? null, source_item_variant: false }
			})()
	const ModuleDetailWithVersion = useMemo(() => function SelectedStudioSkillModuleDetail({ item }: { item: Module }) {
		return <ModuleDetail
			item={item}
			allowItemVariant
			hideBaseVersion
			itemVariant={selectedModuleIndex !== null ? Boolean(moduleItemVariants[selectedModuleIndex]) : false}
			onItemVariantChange={(isItemVariant) => {
				if (selectedModuleIndex === null) return
				setModuleItemVariants((current) => {
					const next = [...current]
					next[selectedModuleIndex] = isItemVariant
					return next
				})
				if (isItemVariant) setModuleCatalogIds((current) => current.map((id, index) => index === selectedModuleIndex ? null : id))
			}}
			onVariantChange={(catalogId) => {
				if (selectedModuleIndex === null) return
				setModuleItemVariants((current) => current.map((value, index) => index === selectedModuleIndex ? false : value))
				setModuleCatalogIds((current) => {
					const next = [...current]
					next[selectedModuleIndex] = catalogId
					return next
				})
			}}
		/>
	}, [selectedModuleIndex, effectiveSkillSource, moduleItemVariants])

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
		const candidateModules = modules.map((current, currentIndex) =>
			currentIndex === index ? module : current
		)
		const candidateRequirements = getSkillStatRequirements(candidateModules)

		if (candidateRequirements.length > 2) {
			setModulePickError(
				`Incompatible module: ${module.name} would add a third different stat requirement.`
			)
			return
		}

		setModulePickError(null)
		setSaveError(null)
		setModuleIds((prev) => {
			const next = [...prev]
			next[index] = module.id
			return next
		})
		setModuleCatalogIds((prev) => {
			const next = [...prev]
			next[index] = module.source_item_variant ? null : module.source_catalog_id ?? null
			return next
		})
		setModuleItemVariants((prev) => {
			const next = [...prev]
			next[index] = Boolean(module.source_item_variant)
			return next
		})
	}

	const removeModule = (index: number) => {
		setModulePickError(null)
		setModuleIds((prev) => {
			const next = [...prev]
			next[index] = null
			return next
		})
		setModuleCatalogIds((prev) => {
			const next = [...prev]
			next[index] = null
			return next
		})
		setModuleItemVariants((prev) => {
			const next = [...prev]
			next[index] = false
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
		setModuleCatalogIds((prev) => {
			const next = [...prev]
			const [moved] = next.splice(from, 1)
			next.splice(to, 0, moved)
			return next
		})
		setModuleItemVariants((prev) => {
			const next = [...prev]
			const [moved] = next.splice(from, 1)
			next.splice(to, 0, moved)
			return next
		})
	}

	const stateSnapshot = useMemo(
		() =>
			JSON.stringify({
				name,
				description,
				statA,
				statB,
				moduleIds,
				moduleCatalogIds,
				moduleItemVariants,
				source: effectiveSkillSource,
				restrictionIds,
			}),
		[name, description, statA, statB, moduleIds, moduleCatalogIds, moduleItemVariants, effectiveSkillSource, restrictionIds]
	)

	const lastPersistedRef = useRef(stateSnapshot)

	const latestStateRef = useRef<SkillDraftPayload>({
		skillId,
		name,
		description,
		statA,
		statB,
		moduleIds,
		moduleCatalogIds,
		moduleItemVariants,
		source: effectiveSkillSource,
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
			moduleCatalogIds,
			moduleItemVariants,
			source: effectiveSkillSource,
			restrictionIds,
		}
	}, [skillId, name, description, statA, statB, moduleIds, moduleCatalogIds, moduleItemVariants, effectiveSkillSource, restrictionIds])

	useEffect(() => {
		return () => {
			// A deleted skill must not be recreated as a draft during unmount.
			if (suppressDraftSaveRef.current) return

			const currentSnapshot = JSON.stringify({
				name: latestStateRef.current.name,
				description: latestStateRef.current.description,
				statA: latestStateRef.current.statA,
				statB: latestStateRef.current.statB,
				moduleIds: latestStateRef.current.moduleIds,
				moduleCatalogIds: latestStateRef.current.moduleCatalogIds,
				moduleItemVariants: latestStateRef.current.moduleItemVariants,
				source: latestStateRef.current.source,
				restrictionIds: latestStateRef.current.restrictionIds,
			})
			if (currentSnapshot === lastPersistedRef.current) return

			const payload = latestStateRef.current
			const hasContent =
				payload.name.trim() !== "" ||
				payload.moduleIds.some((id) => id !== null) ||
				payload.restrictionIds.length > 0

			if (!hasContent) return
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
		if (statRequirements.length > 2) {
			setSaveError(
				"Incompatible module: this skill contains more than two different stat requirements."
			)
			return
		}

		setSaving(true)
		setSaveError(null)

		try {
			const modulePayload = moduleIds
				.map((mid, i) => {
					if (!mid) return null
					const m = modules[i]
					if (!m || m.id !== mid) return null
					return {
						id: crypto.randomUUID(),
						module_id: mid,
						position: i,
						sp_cost: m.tier,
						catalog_id: moduleItemVariants[i] ? null : moduleCatalogIds[i] ?? m.source_catalog_id ?? null,
						item_variant: Boolean(moduleItemVariants[i]),
					}
				})
				.filter(Boolean) as any[]

			await saveSkill({
				id: skillId,
				created_by: identity.created_by,
				creator_tag: identity.creator_tag,
				name: name.trim(),
				description,
				source: effectiveSkillSource,
				stat_a: effectiveStatA,
				stat_b: effectiveStatB,
				slots: totalSlots,
				sp_cost: totalSP,
				// Store the full skill EP cost (restrictions + module adjustments).
				ep_cost: totalEP,
				modules: modulePayload,
				restrictions: restrictionIds,
			})

			await clearDraftForOrigin("skill", resolveDraftUserId(session), originId)
			lastPersistedRef.current = stateSnapshot
			onDraftClear(originId)
			onSaved(skillId)
		} catch (err) {
			console.error("Skill save failed", err)
			setSaveError("Error al guardar. Inténtalo de nuevo.")
		} finally {
			setSaving(false)
		}
	}

	const handleDelete = async () => {
		if (!initialData || deleting) return

		setDeleting(true)
		setSaveError(null)
		// Prevent the autosave-on-close effect from recreating this skill as a draft.
		suppressDraftSaveRef.current = true

		try {
			await deleteSkill(skillId)
			try {
				await onDraftClear(originId)
			} catch (draftError) {
				console.error("Could not clear the deleted skill draft", draftError)
			}
			onDeleted(skillId)
		} catch (err) {
			suppressDraftSaveRef.current = false
			console.error("Skill delete failed", err)
			setSaveError(err instanceof Error ? err.message : "Error al eliminar. Inténtalo de nuevo.")
		} finally {
			setDeleting(false)
		}
	}

	return (
		<div className="skill-editor">
			<header className="skill-editor-header">
				<SkillTypeIcon modules={modules} />
				<input
					type="text"
					className="skill-editor-name"
					placeholder="Nombre del skill"
					value={name}
					onChange={(e) => setName(e.target.value)}
				/>
				<div className="skill-editor-stats">
					<select
						value={effectiveStatA}
						onChange={(e) => setStatA(e.target.value as StatKey)}
						className="skill-editor-stat-select"
						disabled={statRequirements.length >= 1}
						aria-label="Primer stat del skill"
						title={statRequirements[0] ? "Fijado por un módulo" : undefined}
					>
						{PRIMARY_STATS.map((k) => (
							<option key={k} value={k}>
								{STAT_LABELS[k]}
							</option>
						))}
					</select>
					<span className="skill-editor-plus">+</span>
					<select
						value={effectiveStatB}
						onChange={(e) => setStatB(e.target.value as StatKey)}
						className="skill-editor-stat-select"
						disabled={statRequirements.length >= 2}
						aria-label="Segundo stat del skill"
						title={statRequirements[1] ? "Fijado por un módulo" : undefined}
					>
						{PRIMARY_STATS.map((k) => (
							<option key={k} value={k}>
								{STAT_LABELS[k]}
							</option>
						))}
					</select>
				</div>
				<span className="skill-editor-cost-pill">{totalSP} SP</span>
			</header>

			{saveError && <div className="skill-editor-error" role="alert">{saveError}</div>}
			{modulePickError && <div className="skill-editor-error">{modulePickError}</div>}

			<div className="skill-editor-meta-row">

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

				{totalEP !== 0 && (
					<div className="skill-editor-ep-chip">
						<BatteryIcon fill={1} size={14} />
						<span>{totalEP} EP</span>
					</div>
				)}
			</div>

			<section className="skill-editor-slots-section">
				<div className="skill-editor-slots-content">
					<div className="skill-editor-slots-body">
						{detailed ? (
							<SlotListView slots={gridSlots} onModuleClick={(_, index) => setSelectedModuleIndex(index)} />
						) : (
							<SlotGrid slots={gridSlots} mode="edit" iconSize={64} onSlotClick={(i) => setPickerIndex(i)} onSlotRemove={removeModule} onSlotDrop={moveModule} />
						)}
					</div>
					<button type="button" className={`skill-editor-view-toggle${detailed ? " is-expanded" : ""}`} onClick={() => setDetailed((v) => !v)} aria-label={detailed ? "Collapse module details" : "Expand module details"} aria-expanded={detailed} title={detailed ? "Collapse module details" : "Expand module details"}>
						<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false"><path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
					</button>
				</div>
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
				{initialData && (
					<button
						type="button"
						className="skill-editor-delete"
						onClick={() => setConfirmDelete(true)}
						disabled={saving || deleting}
					>
						Eliminar
					</button>
				)}
				<button
					type="button"
					className="skill-editor-save"
					onClick={handleSave}
					disabled={saving || deleting}
				>
					{saving ? "Saving…" : "Save"}
				</button>
			</footer>

			{confirmDelete && (
				<div className="skill-editor-confirm-backdrop" role="presentation">
					<div
						className="skill-editor-confirm"
						role="dialog"
						aria-modal="true"
						aria-labelledby="skill-editor-confirm-title"
					>
						<p id="skill-editor-confirm-title">¿Eliminar el skill “{name}”?</p>
						<div className="skill-editor-confirm-btns">
							<button type="button" onClick={() => setConfirmDelete(false)} disabled={deleting}>
								Cancelar
							</button>
							<button
								type="button"
								className="skill-editor-confirm-danger"
								onClick={() => void handleDelete()}
								disabled={deleting}
							>
								{deleting ? "Eliminando…" : "Eliminar"}
							</button>
						</div>
					</div>
				</div>
			)}

			<ContentDetailModal item={selectedDetailModule} DetailView={ModuleDetailWithVersion} onClose={() => setSelectedModuleIndex(null)} />

			{pickerIndex !== null && (
				<ModulePickerModal
					onPick={(m) => {
						setModuleAt(pickerIndex, m)
						setPickerIndex(null)
					}}
					onClose={() => setPickerIndex(null)}
					variantTypeFilter="all"
					defaultItemVariant={defaultItemVariant}
					hideAbyssalToggle
				/>
			)}
		</div>
	)
}
