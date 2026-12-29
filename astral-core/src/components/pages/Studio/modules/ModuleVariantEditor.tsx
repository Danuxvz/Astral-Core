import { useEffect, useMemo, useState } from "react"
import type { Catalog, Module } from "../../../../types/Types"
import { useCatalogStore } from "../../../../db/store/CatalogStore"
import { useModuleStore } from "../../../../db/store/ModuleStore"
import { useTagStore } from "../../../../db/store/TagStore"
import { deleteModuleVariant, saveModuleVariant } from "../../../../services/ModuleService"
import { buildModuleVariantDiff, getModuleVariant, resolveModuleVariant } from "../../../../services/moduleVariants"
import "../../../styles/CatalogVariantControls.scss"

interface Props { module: Module }
type Editable = Omit<Pick<Module, "name" | "description" | "tier" | "icon" | "tags" | "module_type" | "cost_tag" | "cost_value" | "range_type" | "range_value" | "duration" | "element" | "timing">, "tags"> & { tags: string[] }

export default function ModuleVariantEditor({ module }: Props) {
	const catalogs = useCatalogStore((state) => state.catalogs)
	const catalogLoaded = useCatalogStore((state) => state.loaded)
	const loadCatalogs = useCatalogStore((state) => state.loadCatalogs)
	const options = catalogs
	const tagsLoaded = useTagStore((state) => state.loaded)
	const loadTags = useTagStore((state) => state.loadTags)
	const tagsBySlug = useTagStore((state) => state.tagsBySlug)
	const [catalogId, setCatalogId] = useState("")
	const [variantModule, setVariantModule] = useState(module)
	const [form, setForm] = useState<Editable>(() => ({
		name: module.name, description: module.description, tier: module.tier, icon: module.icon,
		tags: module.tags ?? [], module_type: module.module_type,
		cost_tag: module.cost_tag ?? null, cost_value: module.cost_value ?? null,
		range_type: module.range_type ?? "", range_value: module.range_value ?? "",
		duration: module.duration ?? "", element: module.element ?? null, timing: module.timing ?? null,
	}))
	const [busy, setBusy] = useState(false)
	const [message, setMessage] = useState<string | null>(null)
	const [savedVariant, setSavedVariant] = useState(false)
	useEffect(() => { if (!catalogLoaded) void loadCatalogs() }, [catalogLoaded, loadCatalogs])
	useEffect(() => { if (!tagsLoaded) void loadTags() }, [tagsLoaded, loadTags])
	useEffect(() => { setVariantModule(module) }, [module.id, module.variants])
	const durationOptions = useMemo(() => Object.values(tagsBySlug)
		.filter((tag) => tag.category?.toLowerCase() === "duration")
		.sort((a, b) => (a.sort_order ?? Number.MAX_SAFE_INTEGER) - (b.sort_order ?? Number.MAX_SAFE_INTEGER) || a.name.localeCompare(b.name))
		.map((tag) => tag.slug), [tagsBySlug])
	const timingOptions = useMemo(() => Object.values(tagsBySlug)
		.filter((tag) => tag.category?.toLowerCase() === "special")
		.sort((a, b) => (a.sort_order ?? Number.MAX_SAFE_INTEGER) - (b.sort_order ?? Number.MAX_SAFE_INTEGER) || a.name.localeCompare(b.name))
		.map((tag) => tag.slug), [tagsBySlug])

	useEffect(() => {
		if (!catalogId) return
		const effective = resolveModuleVariant(variantModule, catalogId)
		setForm({
			name: effective.name, description: effective.description, tier: effective.tier, icon: effective.icon,
			tags: effective.tags ?? [], module_type: effective.module_type,
			cost_tag: effective.cost_tag ?? null, cost_value: effective.cost_value ?? null,
			range_type: effective.range_type ?? "", range_value: effective.range_value ?? "",
			duration: effective.duration ?? "", element: effective.element ?? null, timing: effective.timing ?? null,
		})
		setMessage(null)
		setSavedVariant(Boolean(catalogId && getModuleVariant(variantModule, catalogId)))
		// The base editor creates a fresh preview object on each render; only re-seed when the selected constellation changes.
		 
	}, [catalogId, module.id, variantModule])

	const set = <K extends keyof Editable>(key: K, value: Editable[K]) => setForm((current) => ({ ...current, [key]: value }))
	const save = async () => {
		if (!catalogId) return
		setBusy(true); setMessage(null)
		try {
			const edited = { ...module, ...form, icon_tint: true } as Module
			const diff = buildModuleVariantDiff(module, edited)
			const hasOverrides = await saveModuleVariant({ module_id: module.id, catalog_id: catalogId, ...diff })
			setVariantModule((current) => ({
				...current,
				variants: hasOverrides
					? [
							...(current.variants ?? []).filter((variant) => variant.catalog_id !== catalogId),
							{ module_id: module.id, catalog_id: catalogId, ...diff },
						]
					: (current.variants ?? []).filter((variant) => variant.catalog_id !== catalogId),
			}))
			await Promise.all([loadCatalogs(true), useModuleStore.getState().load(true)])
			setSavedVariant(hasOverrides)
			setMessage(hasOverrides
				? "Constellation overrides saved."
				: "Module linked to this constellation. The base version is inherited because there are no overrides.")
		} catch (error) {
			console.error("Failed to save module constellation version", error)
			setMessage(error instanceof Error ? error.message : "Could not save this version.")
		} finally { setBusy(false) }
	}
	const remove = async () => {
		if (!catalogId || !savedVariant) return
		setBusy(true); setMessage(null)
		try {
			await deleteModuleVariant(module.id, catalogId)
			await Promise.all([loadCatalogs(true), useModuleStore.getState().load(true)])
			setVariantModule((current) => ({ ...current, variants: (current.variants ?? []).filter((variant) => variant.catalog_id !== catalogId) }))
			setSavedVariant(false)
			setMessage("Constellation overrides removed. The base module is shown again.")
		}
		catch (error) { setMessage(error instanceof Error ? error.message : "Could not remove this version.") }
		finally { setBusy(false) }
	}

	if (!options.length) return null
	const chosenCatalog: Catalog | undefined = catalogs.find((catalog) => catalog.id === catalogId)
	const hasVariant = savedVariant
	return <section className="module-variant-editor">
		<div className="module-variant-editor-heading">
			<div>
				<span>CONSTELLATION OVERLAYS</span><h3>Catalog versions</h3>
			</div>
		</div>
		<label className="module-variant-editor-catalog"><span>Constellation</span><select value={catalogId} onChange={(event) => setCatalogId(event.target.value)}><option value="">Select a constellation…</option>{catalogs.map((catalog) => <option key={catalog.id} value={catalog.id}>{catalog.name}{catalog.is_central ? " · Abyssal" : ""}</option>)}</select></label>
		{catalogId && chosenCatalog && <>
			<div className="module-variant-editor-fields">
				<label><span>Name override</span><input value={form.name} onChange={(event) => set("name",event.target.value)} /></label>
				<label><span>Tier override</span><input type="number" min={1} max={5} value={form.tier} onChange={(event) => set("tier",Math.max(1,Number(event.target.value)||1))} /></label>
				<label className="module-variant-editor-wide"><span>Description override</span><textarea rows={3} value={form.description} onChange={(event) => set("description",event.target.value)} /></label>
				<label><span>Icon URL / asset</span><input value={form.icon} onChange={(event) => set("icon",event.target.value)} /></label>
				<label><span>Module type</span><select value={form.module_type} onChange={(event) => set("module_type",event.target.value as Module["module_type"])}><option value="effect">Effect</option><option value="range">Range</option><option value="special">Special</option></select></label>
				<label><span>Cost tag</span><input value={form.cost_tag ?? ""} onChange={(event) => set("cost_tag",event.target.value || null)} /></label>
				<label><span>Cost / requirement value</span><input value={form.cost_value ?? ""} onChange={(event) => set("cost_value",event.target.value || null)} /></label>
				{form.module_type === "range" && <><label><span>Range type</span><input value={form.range_type ?? ""} onChange={(event) => set("range_type",event.target.value)} /></label><label><span>Range value</span><input value={String(form.range_value ?? "")} onChange={(event) => set("range_value",event.target.value)} /></label></>}
				{form.module_type === "effect" && <><label><span>Duration</span><select value={form.duration ?? ""} onChange={(event) => set("duration",event.target.value)}><option value="">—</option>{[...new Set([...durationOptions, ...(form.duration ? [form.duration] : [])])].map((entry) => <option key={entry} value={entry}>{tagsBySlug[entry]?.name ?? entry}</option>)}</select></label><label><span>Element</span><input value={form.element ?? ""} onChange={(event) => set("element",(event.target.value || null) as Editable["element"])} /></label></>}
				{form.module_type === "special" && <label><span>Timing</span><select value={form.timing ?? ""} onChange={(event) => set("timing",(event.target.value || null) as Editable["timing"])}><option value="">—</option>{[...new Set([...timingOptions, ...(form.timing ? [form.timing] : [])])].map((entry) => <option key={entry} value={entry}>{tagsBySlug[entry]?.name ?? entry}</option>)}</select></label>}
				<label className="module-variant-editor-wide"><span>Tags for this version (comma-separated)</span><input value={form.tags.join(", ")} onChange={(event) => set("tags",event.target.value.split(",").map((tag) => tag.trim()).filter(Boolean))} /></label>
			</div>
			<div className="module-variant-editor-actions"><button type="button" onClick={() => void remove()} disabled={busy || !hasVariant} className="is-danger">Remove overrides</button><button type="button" onClick={() => void save()} disabled={busy}>{busy ? "Saving…" : "Save constellation version"}</button></div>
			{message && <p className="module-variant-editor-message" role="status">{message}</p>}
		</>}
	</section>
}
