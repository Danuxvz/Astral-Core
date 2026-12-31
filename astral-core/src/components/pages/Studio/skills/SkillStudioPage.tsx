import { useEffect, useMemo, useState } from "react"
import type {
  FilterValue,
  SkillWithModules,
  SkillDraftPayload,
  DraftRecord,
} from "../../../../types/Types"
import SearchBar from "../../../ui/SearchBar"
import FilterPanel from "../../../ui/FilterPanel"
import ItemList from "../../../ui/ItemList"
import SortToggle from "../../../ui/SortToggle"
import { useCatalogStore } from "../../../../db/store/CatalogStore"
import { useSession } from "../../../../db/useSession"
import { useAdminModeStore } from "../../../../db/store/AdminModeStore"
import { useToastStore } from "../../../../db/store/ToastStore"
import { useSkillStore } from "../../../../db/store/SkillStore"
import { getCreatorIdentity } from "../../../../services/CreatorService"
import {
  listDraftsOfType,
  resolveDraftUserId,
  saveDraft,
  clearDraftForOrigin,
} from "../../../../services/DraftService"
import { useModuleStore } from "../../../../db/store/ModuleStore"
import { resolveModuleVariant } from "../../../../services/moduleVariants"
import SkillCard from "../../Catalog/skills/SkillCard"
import { buildSkillFilters } from "../../Catalog/skills/skillsConfig"
import SkillEditor from "./SkillEditor"
import "../../../styles/CatalogBrowser.scss"

const EMPTY_SKILLS: SkillWithModules[] = []

type EditingTarget =
  | { kind: "none" }
  | { kind: "new" }
  | { kind: "skill"; skillId: string }

export default function SkillStudioPage() {
  const { session, loading: sessionLoading } = useSession()
  const adminMode = useAdminModeStore((s) => s.adminMode)
  const identity = useMemo(
    () => getCreatorIdentity(session, adminMode),
    [session, adminMode]
  )
  const userId = resolveDraftUserId(session)

  const skills = useSkillStore(
    (state) => state.userSkillsByUser[identity.created_by] ?? EMPTY_SKILLS
  )
  const loadUserSkills = useSkillStore((state) => state.loadUserSkills)
  const modulesById = useModuleStore((s) => s.byId)
  const coresByCatalog = useCatalogStore((s) => s.coresByCatalog)
  const catalogLoaded = useCatalogStore((s) => s.loaded)
  const loadCatalogs = useCatalogStore((s) => s.loadCatalogs)
  const loadModules = useModuleStore((s) => s.load)

  const [drafts, setDrafts] = useState<DraftRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<EditingTarget>({ kind: "none" })
  const [search, setSearch] = useState("")
  const [sortMode, setSortMode] = useState("tier")
  const [activeFilters, setActiveFilters] = useState<Record<string, FilterValue[]>>({})
  const filters = useMemo(() => buildSkillFilters(), [])

  useEffect(() => {
    void loadModules(true)
    if (!catalogLoaded) void loadCatalogs()
  }, [loadModules, catalogLoaded, loadCatalogs])

  useEffect(() => {
    if (!session) {
      setLoading(false)
      return
    }

    let cancelled = false
    setLoading(true)
    setError(null)
    Promise.all([
      loadUserSkills(identity.created_by),
      listDraftsOfType("skill", userId),
    ])
      .then(([, draftData]) => {
        if (cancelled) return
        setDrafts(draftData)
        setLoading(false)
      })
      .catch((err) => {
        if (cancelled) return
        console.error(err)
        setError("No se pudieron cargar tus skills.")
        setLoading(false)
      })

    return () => { cancelled = true }
  }, [identity.created_by, userId, session, loadUserSkills])

  const skillDrafts = useMemo(() => {
    const map = new Map<string, DraftRecord>()
    for (const draft of drafts) {
      if (draft.published_id) map.set(draft.published_id, draft)
    }
    return map
  }, [drafts])

  const newDraft = useMemo(
    () => drafts.find((draft) => draft.published_id === null) ?? null,
    [drafts]
  )

  const allListItems: SkillWithModules[] = useMemo(() => {
    const items: SkillWithModules[] = []
    if (newDraft) {
      items.push(draftToSkillWithModules(newDraft.payload as SkillDraftPayload, modulesById, null))
    }

    for (const skill of skills) {
      const draft = skillDrafts.get(skill.id)
      if (draft) {
        items.push(draftToSkillWithModules(draft.payload as SkillDraftPayload, modulesById, skill.id))
      } else {
        // Use current module-store records so module metadata refreshes here too.
        items.push({
          ...skill,
          modules: skill.modules.map((slot) => {
            if (!slot) return null as any
            const currentModule = modulesById[slot.module_id]
            return currentModule ? { ...slot, module: currentModule } : slot
          }),
        })
      }
    }

    return items
  }, [newDraft, skillDrafts, skills, modulesById])

  const visibleSkills = useMemo(() => {
    const query = search.trim().toLowerCase()
    const filtered = allListItems.filter((skill) => {
      if (
        query &&
        !skill.name.toLowerCase().includes(query) &&
        !skill.description.toLowerCase().includes(query)
      ) return false

      for (const filter of filters) {
        const values = activeFilters[filter.key]
        if (values && values.length > 0 && !filter.match(skill, values, undefined)) return false
      }
      return true
    })
    return filtered.sort((a, b) => {
      if (sortMode === "name") return a.name.localeCompare(b.name)
      const firstModule = (skill: SkillWithModules) => skill.modules.filter((slot) => slot?.module).slice().sort((x, y) => resolveModuleVariant(x.module, x.catalog_id ?? x.module.origin_catalog_id ?? null).tier - resolveModuleVariant(y.module, y.catalog_id ?? y.module.origin_catalog_id ?? null).tier)[0]
      const aFirst = firstModule(a)
      const bFirst = firstModule(b)
      const tierOrder = (aFirst ? resolveModuleVariant(aFirst.module, aFirst.catalog_id ?? aFirst.module.origin_catalog_id ?? null).tier : 999) - (bFirst ? resolveModuleVariant(bFirst.module, bFirst.catalog_id ?? bFirst.module.origin_catalog_id ?? null).tier : 999)
      if (tierOrder) return tierOrder
      const coreName = (slot: typeof aFirst) => {
        if (!slot) return "\uffff"
        const catalogId = slot.catalog_id ?? slot.module.origin_catalog_id ?? ""
        return coresByCatalog[catalogId]?.[0]?.name ?? "\uffff"
      }
      return coreName(aFirst).localeCompare(coreName(bFirst)) || a.name.localeCompare(b.name)
    })
  }, [allListItems, search, activeFilters, filters, sortMode, coresByCatalog])

  const handleToggleFilter = (key: string, value: FilterValue) => {
    setActiveFilters((previous) => {
      const current = previous[key] ?? []
      const next = current.includes(value)
        ? current.filter((entry) => entry !== value)
        : [...current, value]
      return { ...previous, [key]: next }
    })
  }

  const handleSelect = (item: SkillWithModules) => {
    if (item.isDraft) {
      if (newDraft && (newDraft.payload as SkillDraftPayload).skillId === item.id) {
        setEditing({ kind: "new" })
        return
      }
    }
    setEditing({ kind: "skill", skillId: item.id })
  }

  const handleDraftSave = async (payload: SkillDraftPayload, originId: string | null) => {
    await saveDraft("skill", userId, originId, payload)
    setDrafts(await listDraftsOfType("skill", userId))
  }

  const handleDraftClear = async (originId: string | null) => {
    await clearDraftForOrigin("skill", userId, originId)
    setDrafts(await listDraftsOfType("skill", userId))
  }

  const refreshAfterSave = async () => {
    try {
      await loadUserSkills(identity.created_by, true)
      setDrafts(await listDraftsOfType("skill", userId))
    } catch (err) {
      console.error("Refresh after save failed:", err)
    }
  }

  const editorProps = (() => {
    if (editing.kind === "none") return null
    if (editing.kind === "new") {
      return {
        key: "new",
        originId: null,
        initialData: undefined,
        draftPayload: newDraft ? (newDraft.payload as SkillDraftPayload) : undefined,
      }
    }

    const skill = skills.find((entry) => entry.id === editing.skillId)
    const draft = skillDrafts.get(editing.skillId)
    return {
      key: editing.skillId,
      originId: editing.skillId,
      initialData: skill,
      draftPayload: draft ? (draft.payload as SkillDraftPayload) : undefined,
    }
  })()

  if (sessionLoading) {
    return <main className="catalog-browser"><div className="item-list-state">Cargando…</div></main>
  }
  if (!session) {
    return (
      <main className="catalog-browser">
        <div className="item-list-state">Inicia sesión para crear y editar tus skills.</div>
      </main>
    )
  }

  return (
    <main className="catalog-browser skill-studio">
      <header className="catalog-browser-header">
        <h1>Skills Studio</h1>
        <p>Habilidades que has creado.</p>
      </header>
      <div className="catalog-browser-layout">
        <section className="catalog-browser-left">
          <SearchBar value={search} onChange={setSearch} placeholder="Buscar skills…" trailing={<SortToggle modes={[{ key: "tier", label: "Tier" }, { key: "name", label: "Alfabético" }]} currentKey={sortMode} onChange={setSortMode} />} />
          <FilterPanel
            filters={filters}
            items={allListItems}
            active={activeFilters}
            onToggle={handleToggleFilter}
            onClear={() => setActiveFilters({})}
            context={undefined}
          />
          <button type="button" className="studio-add-btn" onClick={() => setEditing({ kind: "new" })}>
            + Nuevo skill
          </button>
          <ItemList
            items={visibleSkills}
            loading={loading}
            error={error}
            getId={(skill) => skill.id}
            selectedId={editing.kind === "new"
              ? newDraft ? (newDraft.payload as SkillDraftPayload).skillId : null
              : editing.kind === "skill" ? editing.skillId : null}
            onSelect={handleSelect}
            ItemCard={SkillCard}
            emptyMessage="No tienes skills creados todavía."
            groupBy={() => null}
          />
        </section>
        <section className="catalog-browser-right">
          {editorProps === null ? (
            <div className="detail-panel is-empty"><p>Selecciona un skill o crea uno nuevo.</p></div>
          ) : (
            <SkillEditor
              key={editorProps.key}
              initialData={editorProps.initialData}
              draftPayload={editorProps.draftPayload}
              originId={editorProps.originId}
              onSaved={async () => {
                setEditing({ kind: "none" })
                await refreshAfterSave()
                useToastStore.getState().push("¡Skill guardado!", "success")
              }}
              onDeleted={async () => {
                setEditing({ kind: "none" })
                await refreshAfterSave()
                useToastStore.getState().push("Skill eliminado.", "success")
              }}
              onDraftSave={handleDraftSave}
              onDraftClear={handleDraftClear}
            />
          )}
        </section>
      </div>
    </main>
  )
}

function draftToSkillWithModules(
  payload: SkillDraftPayload,
  modulesById: Record<string, any>,
  originId: string | null
): SkillWithModules {
  const modules = payload.moduleIds.map((moduleId, index) => {
    if (!moduleId) return null
    const module = modulesById[moduleId]
    if (!module) return null
    return {
      id: `draft-${payload.skillId}-${index}`,
      skill_id: payload.skillId,
      module_id: moduleId,
      position: index,
      sp_cost: module.tier,
      module,
    }
  })
  const spCost = modules.reduce((sum, entry) => sum + (entry?.module?.tier ?? 0), 0)

  return {
    id: payload.skillId,
    created_by: originId ?? "draft",
    name: payload.name,
    description: payload.description,
    contentType: "skill",
    source: "core",
    stat_a: payload.statA,
    stat_b: payload.statB,
    slots: payload.moduleIds.length,
    spCost,
    epCost: 0,
    modules: modules as any,
    restriction_ids: payload.restrictionIds,
    isDraft: true,
  }
}
