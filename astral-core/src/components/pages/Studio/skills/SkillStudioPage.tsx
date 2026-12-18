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
import { useSession } from "../../../../db/useSession"
import { useAdminModeStore } from "../../../../db/store/AdminModeStore"
import { useToastStore } from "../../../../db/store/ToastStore"
import { getCreatorIdentity } from "../../../../services/CreatorService"
import { fetchUserSkillsFull } from "../../../../services/SkillService"
import {
  listDraftsOfType,
  resolveDraftUserId,
  saveDraft,
  clearDraftForOrigin,
} from "../../../../services/DraftService"
import { useModuleStore } from "../../../../db/store/ModuleStore"
import SkillCard from "../../Catalog/skills/SkillCard"
import { buildSkillFilters } from "../../Catalog/skills/skillsConfig"
import SkillEditor from "./SkillEditor"
import "../../../styles/CatalogBrowser.scss"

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

  const modulesById = useModuleStore((s) => s.byId)
  const loadModules = useModuleStore((s) => s.load)

  const [skills, setSkills] = useState<SkillWithModules[]>([])
  const [drafts, setDrafts] = useState<DraftRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  const [editing, setEditing] = useState<EditingTarget>({ kind: "none" })

  const [search, setSearch] = useState("")
  const [activeFilters, setActiveFilters] = useState<
    Record<string, FilterValue[]>
  >({})

  const filters = useMemo(() => buildSkillFilters(), [])

  useEffect(() => {
    loadModules()
  }, [loadModules])

  useEffect(() => {
    if (!session) {
      setLoading(false)
      return
    }
    setLoading(true)
    Promise.all([
      fetchUserSkillsFull(identity.created_by),
      listDraftsOfType("skill", userId),
    ])
      .then(([skillData, draftData]) => {
        setSkills(skillData)
        setDrafts(draftData)
        setLoading(false)
      })
      .catch((err) => {
        console.error(err)
        setError("No se pudieron cargar tus skills.")
        setLoading(false)
      })
  }, [identity.created_by, userId, reloadKey, session])

  // Map skillId → draft for skill edits
  const skillDrafts = useMemo(() => {
    const m = new Map<string, DraftRecord>()
    for (const d of drafts) {
      if (d.published_id) m.set(d.published_id, d)
    }
    return m
  }, [drafts])

  // New-skill draft (published_id = null)
  const newDraft = useMemo(
    () => drafts.find((d) => d.published_id === null) ?? null,
    [drafts]
  )

  // Build the full list: new draft (if exists) + saved skills, each annotated
  const allListItems: SkillWithModules[] = useMemo(() => {
    const items: SkillWithModules[] = []

    if (newDraft) {
      const payload = newDraft.payload as SkillDraftPayload
      items.push(draftToSkillWithModules(payload, modulesById, null))
    }

    for (const skill of skills) {
      const skillDraft = skillDrafts.get(skill.id)
      if (skillDraft) {
        const payload = skillDraft.payload as SkillDraftPayload
        items.push(draftToSkillWithModules(payload, modulesById, skill.id))
      } else {
        items.push(skill)
      }
    }

    return items
  }, [newDraft, skillDrafts, skills, modulesById])

  const visibleSkills = useMemo(() => {
    const q = search.trim().toLowerCase()
    return allListItems.filter((s) => {
      if (
        q &&
        !s.name.toLowerCase().includes(q) &&
        !s.description.toLowerCase().includes(q)
      ) {
        return false
      }
      for (const filter of filters) {
        const values = activeFilters[filter.key]
        if (values && values.length > 0) {
          if (!filter.match(s, values, undefined)) return false
        }
      }
      return true
    })
  }, [allListItems, search, activeFilters, filters])

  const handleToggleFilter = (key: string, value: FilterValue) => {
    setActiveFilters((prev) => {
      const current = prev[key] ?? []
      const exists = current.includes(value)
      const next = exists
        ? current.filter((v) => v !== value)
        : [...current, value]
      return { ...prev, [key]: next }
    })
  }

  const handleNewSkill = () => {
    setEditing({ kind: "new" })
  }

  const handleSelect = (item: SkillWithModules) => {
    if (item.isDraft) {
      if (
        newDraft &&
        (newDraft.payload as SkillDraftPayload).skillId === item.id
      ) {
        setEditing({ kind: "new" })
        return
      }
      // Draft of an existing skill — route to that skill's editor, it will load the draft
      setEditing({ kind: "skill", skillId: item.id })
      return
    }
    setEditing({ kind: "skill", skillId: item.id })
  }

  const handleDraftSave = async (
    payload: SkillDraftPayload,
    originId: string | null
  ) => {
    await saveDraft("skill", userId, originId, payload)
    setDrafts(await listDraftsOfType("skill", userId))
  }

  const handleDraftClear = async (originId: string | null) => {
    await clearDraftForOrigin("skill", userId, originId)
    setDrafts(await listDraftsOfType("skill", userId))
  }

  const refreshAfterSave = async () => {
    try {
      const [skillData, draftData] = await Promise.all([
        fetchUserSkillsFull(identity.created_by),
        listDraftsOfType("skill", userId),
      ])
      setSkills(skillData)
      setDrafts(draftData)
    } catch (err) {
      console.error("Refresh after save failed:", err)
    }
  }

  // ── Render target selection ────────────────────────────────

  const editorProps = (() => {
    if (editing.kind === "none") return null

    if (editing.kind === "new") {
      const payload = newDraft
        ? (newDraft.payload as SkillDraftPayload)
        : undefined
      return {
        key: "new",
        originId: null,
        initialData: undefined,
        draftPayload: payload,
      }
    }

    const skill = skills.find((s) => s.id === editing.skillId)
    const skillDraft = skillDrafts.get(editing.skillId)
    const draftPayload = skillDraft
      ? (skillDraft.payload as SkillDraftPayload)
      : undefined

    return {
      key: editing.skillId,
      originId: editing.skillId,
      initialData: skill,
      draftPayload,
    }
  })()

  if (sessionLoading) {
    return (
      <main className="catalog-browser">
        <div className="item-list-state">Cargando…</div>
      </main>
    )
  }

  if (!session) {
    return (
      <main className="catalog-browser">
        <div className="item-list-state">
          Inicia sesión para crear y editar tus skills.
        </div>
      </main>
    )
  }

  return (
    <main className="catalog-browser skill-studio">
      <header className="catalog-browser-header">
        <h1>Mis Skills</h1>
        <p>Habilidades que has creado.</p>
      </header>

      <div className="catalog-browser-layout">
        <section className="catalog-browser-left">
          <SearchBar
            value={search}
            onChange={setSearch}
            placeholder="Buscar skills…"
          />

          <FilterPanel
            filters={filters}
            items={allListItems}
            active={activeFilters}
            onToggle={handleToggleFilter}
            onClear={() => setActiveFilters({})}
            context={undefined}
          />

          <button
            type="button"
            className="studio-add-btn"
            onClick={handleNewSkill}
          >
            + Nuevo skill
          </button>

          <ItemList
            items={visibleSkills}
            loading={loading}
            error={error}
            getId={(s) => s.id}
            selectedId={
              editing.kind === "new"
                ? newDraft
                  ? (newDraft.payload as SkillDraftPayload).skillId ?? null
                  : null
                : editing.kind === "skill"
                ? editing.skillId
                : null
            }
            onSelect={handleSelect}
            ItemCard={SkillCard}
            emptyMessage="No tienes skills creados todavía."
            groupBy={() => null}
          />
        </section>

        <section className="catalog-browser-right">
          {editorProps === null ? (
            <div className="detail-panel is-empty">
              <p>Selecciona un skill o crea uno nuevo.</p>
            </div>
          ) : (
            <SkillEditor
              key={editorProps.key}
              initialData={editorProps.initialData}
              draftPayload={editorProps.draftPayload}
              originId={editorProps.originId}
              onSaved={async () => {
                setEditing({ kind: "none" })
                await refreshAfterSave()
                setReloadKey((k) => k + 1)
                useToastStore.getState().push("¡Skill guardado!", "success")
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

/* ─── Helpers ──────────────────────────────────────────────── */

function draftToSkillWithModules(
  payload: SkillDraftPayload,
  modulesById: Record<string, any>,
  originId: string | null
): SkillWithModules {
  const modules = payload.moduleIds.map((mid, i) => {
    if (!mid) return null
    const m = modulesById[mid]
    if (!m) return null
    return {
      id: `draft-${payload.skillId}-${i}`,
      skill_id: payload.skillId,
      module_id: mid,
      position: i,
      sp_cost: m.tier,
      module: m,
    }
  })
  const spCost = modules.reduce((sum, m) => sum + (m?.module?.tier ?? 0), 0)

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