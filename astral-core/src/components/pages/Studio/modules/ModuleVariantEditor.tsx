import { useEffect, useMemo, useState } from "react"
import type { Catalog, Module } from "../../../../types/Types"
import { useCatalogStore } from "../../../../db/store/CatalogStore"
import { useModuleStore } from "../../../../db/store/ModuleStore"
import { useTagStore } from "../../../../db/store/TagStore"
import {
  deleteModuleItemVariant,
  deleteModuleVariant,
  saveModuleItemVariant,
  saveModuleVariant,
} from "../../../../services/ModuleService"
import {
  buildModuleVariantDiff,
  getModuleVariant,
  resolveItemModuleVariant,
  resolveModuleVariant,
} from "../../../../services/moduleVariants"
import TierSelector from "../../../ui/TierSelector"
import "../../../styles/CatalogVariantControls.scss"

interface Props { module: Module }
type Scope = "catalog" | "item"
type Editable = Pick<Module,
  "name" | "description" | "tier" | "module_type" | "cost_tag" | "cost_value" |
  "range_type" | "range_value" | "duration" | "element" | "timing"
> & { tags: string[] }

function toEditable(module: Module): Editable {
  return {
    name: module.name,
    description: module.description,
    tier: module.tier,
    tags: [...(module.tags ?? [])],
    module_type: module.module_type,
    cost_tag: module.cost_tag ?? null,
    cost_value: module.cost_value ?? null,
    range_type: module.range_type ?? "",
    range_value: module.range_value ?? "",
    duration: module.duration ?? "",
    element: module.element ?? null,
    timing: module.timing ?? null,
  }
}

export default function ModuleVariantEditor({ module }: Props) {
  const catalogs = useCatalogStore((state) => state.catalogs)
  const catalogLoaded = useCatalogStore((state) => state.loaded)
  const loadCatalogs = useCatalogStore((state) => state.loadCatalogs)
  const tagsLoaded = useTagStore((state) => state.loaded)
  const loadTags = useTagStore((state) => state.loadTags)
  const tagsBySlug = useTagStore((state) => state.tagsBySlug)
  const [scope, setScope] = useState<Scope>("catalog")
  const [catalogId, setCatalogId] = useState("")
  const [workingModule, setWorkingModule] = useState(module)
  const [form, setForm] = useState<Editable>(() => toEditable(module))
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [savedVariant, setSavedVariant] = useState(false)

  useEffect(() => { if (!catalogLoaded) void loadCatalogs() }, [catalogLoaded, loadCatalogs])
  useEffect(() => { if (!tagsLoaded) void loadTags() }, [tagsLoaded, loadTags])

  const effectiveModule = scope === "item"
    ? resolveItemModuleVariant(workingModule)
    : resolveModuleVariant(workingModule, catalogId || null)
  const chosenCatalog: Catalog | undefined = catalogs.find((catalog) => catalog.id === catalogId)

  useEffect(() => {
    setWorkingModule(module)
  }, [module.id, module.variants, module.item_only_variant])

  useEffect(() => {
    setForm(toEditable(effectiveModule))
    setMessage(null)
    setSavedVariant(scope === "item"
      ? Boolean(workingModule.item_only_variant)
      : Boolean(catalogId && getModuleVariant(workingModule, catalogId)))
    // Intentionally re-seed only when the selected overlay changes, not on every
    // keystroke in the editor's form state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workingModule.id, workingModule.variants, workingModule.item_only_variant, scope, catalogId])

  const durationOptions = useMemo(() => Object.values(tagsBySlug)
    .filter((tag) => tag.category?.toLowerCase() === "duration")
    .sort((a, b) => (a.sort_order ?? Number.MAX_SAFE_INTEGER) - (b.sort_order ?? Number.MAX_SAFE_INTEGER) || a.name.localeCompare(b.name))
    .map((tag) => tag.slug), [tagsBySlug])
  const timingOptions = useMemo(() => Object.values(tagsBySlug)
    .filter((tag) => tag.category?.toLowerCase() === "special")
    .sort((a, b) => (a.sort_order ?? Number.MAX_SAFE_INTEGER) - (b.sort_order ?? Number.MAX_SAFE_INTEGER) || a.name.localeCompare(b.name))
    .map((tag) => tag.slug), [tagsBySlug])

  const set = <K extends keyof Editable>(key: K, value: Editable[K]) => {
    setForm((current) => ({ ...current, [key]: value }))
  }

  const save = async () => {
    if (scope === "catalog" && !catalogId) return
    setBusy(true)
    setMessage(null)
    try {
      const edited = { ...workingModule, ...form, icon_tint: true } as Module
      const diff = buildModuleVariantDiff(workingModule, edited)
      const hasOverrides = scope === "item"
        ? await saveModuleItemVariant({ module_id: workingModule.id, ...diff })
        : await saveModuleVariant({ module_id: workingModule.id, catalog_id: catalogId, ...diff })

      if (scope === "item") {
        setWorkingModule((current) => ({
          ...current,
          item_only_variant: hasOverrides ? {
            module_id: current.id,
            ...diff,
            updated_at: new Date().toISOString(),
          } : null,
        }))
      } else {
        setWorkingModule((current) => ({
          ...current,
          variants: hasOverrides
            ? [
                ...(current.variants ?? []).filter((variant) => variant.catalog_id !== catalogId),
                { module_id: current.id, catalog_id: catalogId, ...diff, updated_at: new Date().toISOString() },
              ]
            : (current.variants ?? []).filter((variant) => variant.catalog_id !== catalogId),
        }))
      }
      setSavedVariant(hasOverrides)
      await Promise.all([loadCatalogs(true), useModuleStore.getState().load(true)])
      setMessage(scope === "item"
        ? hasOverrides ? "Item version saved." : "Item overrides cleared; Item Skills and Components inherit the base module."
        : hasOverrides
          ? "Constellation overrides saved."
          : "Module linked to this constellation. The base version is inherited because there are no overrides.")
    } catch (error) {
      console.error("Failed to save module version", error)
      setMessage(error instanceof Error ? error.message : "Could not save this version.")
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (busy || !savedVariant) return
    if (scope === "catalog" && !catalogId) return
    setBusy(true)
    setMessage(null)
    try {
      if (scope === "item") {
        await deleteModuleItemVariant(workingModule.id)
        setWorkingModule((current) => ({ ...current, item_only_variant: null }))
      } else {
        await deleteModuleVariant(workingModule.id, catalogId)
        setWorkingModule((current) => ({ ...current, variants: (current.variants ?? []).filter((variant) => variant.catalog_id !== catalogId) }))
      }
      await Promise.all([loadCatalogs(true), useModuleStore.getState().load(true)])
      setSavedVariant(false)
      setForm(toEditable(workingModule))
      setMessage(scope === "item"
        ? "Item overrides removed. Item Skills and Components now use the base module."
        : "Constellation overrides removed. The base module is shown again.")
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not remove this version.")
    } finally {
      setBusy(false)
    }
  }

  const canEdit = scope === "item" || Boolean(catalogId && chosenCatalog)
  const title = scope === "item" ? "Item version" : "Constellation version"

  return <section className="module-variant-editor">
    <div className="module-variant-editor-heading">
      <div>
        <span>MODULE VERSIONS</span>
        <h3>Version overlays</h3>
        <p>The Item version is used by Components and Item-source Skills. It is not a constellation and never appears in the constellation wheel.</p>
      </div>
    </div>

    <div className="module-variant-editor-scope" role="tablist" aria-label="Module version scope">
      <button type="button" role="tab" aria-selected={scope === "catalog"} className={scope === "catalog" ? "is-active" : ""} onClick={() => setScope("catalog")}>Constellation</button>
      <button type="button" role="tab" aria-selected={scope === "item"} className={scope === "item" ? "is-active" : ""} onClick={() => setScope("item")}>Item</button>
    </div>

    {scope === "catalog" && <label className="module-variant-editor-catalog">
      <span>Constellation</span>
      <select value={catalogId} onChange={(event) => setCatalogId(event.target.value)}>
        <option value="">Select a constellation…</option>
        {catalogs.map((catalog) => <option key={catalog.id} value={catalog.id}>{catalog.name}{catalog.is_central ? " · Abyssal" : ""}</option>)}
      </select>
    </label>}

    {canEdit && <>
      <div className="module-variant-editor-context">Editing: <strong>{title}{scope === "catalog" && chosenCatalog ? ` · ${chosenCatalog.name}` : ""}</strong></div>
      <div className="module-variant-editor-fields">
        <label><span>Name override</span><input value={form.name} onChange={(event) => set("name", event.target.value)} /></label>
        <div className="module-variant-editor-tier"><span>Tier override</span><TierSelector value={form.tier} onChange={(tier) => set("tier", tier)} /></div>
        <label className="module-variant-editor-wide"><span>Description override</span><textarea rows={3} value={form.description} onChange={(event) => set("description", event.target.value)} /></label>
        <label><span>Module type</span><select value={form.module_type} onChange={(event) => set("module_type", event.target.value as Module["module_type"])}><option value="effect">Effect</option><option value="range">Range</option><option value="special">Special</option></select></label>
        <label><span>Cost tag</span><input value={form.cost_tag ?? ""} onChange={(event) => set("cost_tag", event.target.value || null)} /></label>
        <label><span>Cost / requirement value</span><input value={form.cost_value ?? ""} onChange={(event) => set("cost_value", event.target.value || null)} /></label>
        {form.module_type === "range" && <>
          <label><span>Range type</span><input value={form.range_type ?? ""} onChange={(event) => set("range_type", event.target.value)} /></label>
          <label><span>Range value</span><input value={String(form.range_value ?? "")} onChange={(event) => set("range_value", event.target.value)} /></label>
        </>}
        {form.module_type === "effect" && <>
          <label><span>Duration</span><select value={form.duration ?? ""} onChange={(event) => set("duration", event.target.value)}><option value="">—</option>{[...new Set([...durationOptions, ...(form.duration ? [form.duration] : [])])].map((entry) => <option key={entry} value={entry}>{tagsBySlug[entry]?.name ?? entry}</option>)}</select></label>
          <label><span>Element</span><input value={form.element ?? ""} onChange={(event) => set("element", (event.target.value || null) as Editable["element"])} /></label>
        </>}
        {form.module_type === "special" && <label><span>Timing</span><select value={form.timing ?? ""} onChange={(event) => set("timing", (event.target.value || null) as Editable["timing"])}><option value="">—</option>{[...new Set([...timingOptions, ...(form.timing ? [form.timing] : [])])].map((entry) => <option key={entry} value={entry}>{tagsBySlug[entry]?.name ?? entry}</option>)}</select></label>}
        <label className="module-variant-editor-wide"><span>Tags for this version (comma-separated)</span><input value={form.tags.join(", ")} onChange={(event) => set("tags", event.target.value.split(",").map((tag) => tag.trim()).filter(Boolean))} /></label>
      </div>
      <div className="module-variant-editor-actions">
        <button type="button" onClick={() => void remove()} disabled={busy || !savedVariant} className="is-danger">Remove overrides</button>
        <button type="button" onClick={() => void save()} disabled={busy}>{busy ? "Saving…" : scope === "item" ? "Save Item version" : "Save constellation version"}</button>
      </div>
      {message && <p className="module-variant-editor-message" role="status">{message}</p>}
    </>}
  </section>
}
