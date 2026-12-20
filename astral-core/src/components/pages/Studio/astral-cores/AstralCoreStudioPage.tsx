import { useEffect, useMemo, useRef, useState } from "react"
import { Navigate } from "react-router-dom"
import type {
  AstralCore,
  Catalog,
  Module,
  Perk,
  StatUpgrade,
  DraftRecord,
} from "../../../../types/Types"
import type { StatKey } from "../../../../types/character/Stats"
import { useSession } from "../../../../db/useSession"
import { isAdminSession } from "../../../../services/CreatorService"
import {
  deleteAdminAstralCore,
  deleteAdminCatalog,
  fetchAdminAstralCoreData,
  invalidateAdminStudioCaches,
  moveModulesIntoCatalog,
  saveAdminAstralCore,
  saveAdminCatalog,
  saveCorePerkAssignments,
  syncAbyssalCatalogModules,
  type AdminAstralCoreData,
} from "../../../../services/AdminAstralCoreService"
import { useCatalogStore } from "../../../../db/store/CatalogStore"
import { useModuleStore } from "../../../../db/store/ModuleStore"
import { usePerkStore } from "../../../../db/store/PerkStore"
import RichTextEditor from "../../../ui/RichTextEditor"
import ModuleIcon from "../../../ui/ModuleIcon"
import CatalogModuleIcon from "../../../ui/CatalogModuleIcon"
import IconUploader from "../../../ui/IconUploader"
import SlotGrid, { type GridSlot } from "../../../ui/SlotGrid"
import ModulePickerModal from "../../../ui/ModulePickerModal"
import SortToggle from "../../../ui/SortToggle"
import { listDraftsOfType, resolveDraftUserId, saveDraft, clearDraftForOrigin } from "../../../../services/DraftService"
import "../../../styles/CatalogBrowser.scss"
import "../../../styles/AstralCoreStudio.scss"

type StudioMode = "cores" | "catalogs"
type StatChoice = StatKey | "any"

type CoreForm = {
  id: string
  name: string
  description: string
  catalogId: string
  icon: string
  sortOrder: string
  unlockRewards: string
  statUpgrades: Record<string, StatUpgrade[]>
  perkIds: string[]
  creationModuleIds: string[]
  unlockModuleIds: string[]
  unlockPerkId: string
}

type CatalogForm = {
  id: string
  name: string
  description: string
  color: string
  icon: string
  alignmentPosition: string
  isCentral: boolean
  moduleIds: string[]
  perkIds: string[]
}

type AssociationOption = {
  id: string
  label: string
  detail: string
  icon?: string
  module?: Module
}

const STAT_OPTIONS: { value: StatChoice; label: string }[] = [
  { value: "any", label: "Cualquiera" },
  { value: "mig", label: "MIG" },
  { value: "dex", label: "DEX" },
  { value: "wlp", label: "WLP" },
  { value: "int", label: "INT" },
  { value: "stl", label: "STL" },
  { value: "hp", label: "HP" },
  { value: "ep", label: "EP" },
  { value: "df", label: "DF" },
  { value: "dm", label: "DM" },
  { value: "impr", label: "IMPR" },
  { value: "mov", label: "MOV" },
  { value: "atk", label: "ATK" },
  { value: "dmg", label: "DMG" },
  { value: "equip", label: "EQUIP" },
]

const emptyCoreForm = (): CoreForm => ({
  id: crypto.randomUUID(),
  name: "",
  description: "",
  catalogId: "",
  icon: "",
  sortOrder: "",
  unlockRewards: "",
  statUpgrades: {},
  perkIds: [],
  creationModuleIds: [],
  unlockModuleIds: [],
  unlockPerkId: "",
})

const emptyCatalogForm = (): CatalogForm => ({
  id: crypto.randomUUID(),
  name: "",
  description: "",
  color: "#7aa2f7",
  icon: "✦",
  alignmentPosition: "",
  isCentral: false,
  moduleIds: [],
  perkIds: [],
})

function coreToForm(core: AstralCore, perks: Perk[]): CoreForm {
  return {
    id: core.id,
    name: core.name,
    description: core.description ?? "",
    catalogId: core.catalog_id ?? "",
    icon: core.icon ?? "",
    sortOrder: core.sort_order == null ? "" : String(core.sort_order),
    unlockRewards: core.unlock_rewards ?? "",
    statUpgrades: core.stat_upgrades ?? {},
    perkIds: perks.filter((perk) => perk.astral_core_id === core.id).map((perk) => perk.id),
    unlockPerkId: (core as AstralCore & { unlock_rewards_config?: { unlock_perk_id?: string | null } }).unlock_rewards_config?.unlock_perk_id ?? "",
    creationModuleIds: (core as AstralCore & { unlock_rewards_config?: { creation_module_ids?: string[] } }).unlock_rewards_config?.creation_module_ids ?? [],
    unlockModuleIds: (core as AstralCore & { unlock_rewards_config?: { unlock_module_ids?: string[] } }).unlock_rewards_config?.unlock_module_ids ?? [],
  }
}

function catalogToForm(catalog: Catalog): CatalogForm {
  return {
    id: catalog.id,
    name: catalog.name,
    description: catalog.description ?? "",
    color: catalog.color || "#7aa2f7",
    icon: (catalog as Catalog & { icon?: string }).icon || "✦",
    alignmentPosition:
      catalog.alignment_position == null ? "" : String(catalog.alignment_position),
    isCentral: catalog.is_central === true,
    moduleIds: catalog.modules ?? [],
    perkIds: catalog.perks ?? [],
  }
}

function orderedCores(cores: AstralCore[]): AstralCore[] {
  return [...cores].sort((a, b) => {
    const aOrder = a.sort_order ?? 9999
    const bOrder = b.sort_order ?? 9999
    return aOrder - bOrder || a.name.localeCompare(b.name)
  })
}

export default function AstralCoreStudioPage() {
  const { session, loading: sessionLoading } = useSession()
  const userId = resolveDraftUserId(session)
  const [drafts, setDrafts] = useState<DraftRecord[]>([])
  const draftTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const latestDraftRef = useRef<{ type: "astral_core" | "catalog"; originId: string | null; payload: unknown } | null>(null)
  const cleanSnapshotRef = useRef("")
  const [data, setData] = useState<AdminAstralCoreData>({
    astralCores: [],
    catalogs: [],
    modules: [],
    perks: [],
  })
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [mode, setMode] = useState<StudioMode>("cores")
  const [search, setSearch] = useState("")
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [isNew, setIsNew] = useState(false)
  const [coreForm, setCoreForm] = useState<CoreForm>(emptyCoreForm)
  const [catalogForm, setCatalogForm] = useState<CatalogForm>(emptyCatalogForm)
  const [perkSearch, setPerkSearch] = useState("")
  const [moduleSearch, setModuleSearch] = useState("")
  const [moduleSort, setModuleSort] = useState("type")
  const [catalogPerkSearch, setCatalogPerkSearch] = useState("")
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [modulePickerIndex, setModulePickerIndex] = useState<number | null>(null)
  const [modulePickerTarget, setModulePickerTarget] = useState<"creation" | "unlock" | null>(null)
  const [constellationMenuOpen, setConstellationMenuOpen] = useState(false)
  const constellationPickerRef = useRef<HTMLDivElement>(null)

  const loadCatalogStore = useCatalogStore((state) => state.loadCatalogs)
  const loadModuleStore = useModuleStore((state) => state.load)
  const loadPerkStore = usePerkStore((state) => state.load)

  async function refreshData(): Promise<AdminAstralCoreData> {
    const fresh = await fetchAdminAstralCoreData()
    setData(fresh)
    return fresh
  }

  useEffect(() => {
    let cancelled = false

    async function load() {
      if (sessionLoading) return
      if (!session || !isAdminSession(session)) {
        setLoading(false)
        return
      }

      setLoading(true)
      setLoadError(null)
      try {
        const fresh = await fetchAdminAstralCoreData()
        if (!cancelled) setData(fresh)
      } catch (error) {
        console.error("Failed to load Astral Core Studio", error)
        if (!cancelled) setLoadError(error instanceof Error ? error.message : "No se pudieron cargar los datos.")
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [session, sessionLoading])

  useEffect(() => {
    if (!session || sessionLoading || !isAdminSession(session)) return
    Promise.all([listDraftsOfType("astral_core", userId), listDraftsOfType("catalog", userId)])
      .then(([coreDrafts, catalogDrafts]) => setDrafts([...coreDrafts, ...catalogDrafts]))
      .catch((error) => console.warn("Could not load Astral Core Studio drafts", error))
  }, [session, sessionLoading, userId])

  useEffect(() => () => {
    if (draftTimerRef.current) clearTimeout(draftTimerRef.current)
    const pending = latestDraftRef.current
    if (pending) void saveDraft(pending.type, userId, pending.originId, pending.payload)
  }, [userId])

  const sortedCores = useMemo(() => orderedCores(data.astralCores), [data.astralCores])
  const sortedCatalogs = useMemo(
    () => [...data.catalogs].sort((a, b) => {
      const aOrder = a.alignment_position ?? 9999
      const bOrder = b.alignment_position ?? 9999
      return aOrder - bOrder || a.name.localeCompare(b.name)
    }),
    [data.catalogs]
  )

  const visibleCores = useMemo(() => {
    const query = search.trim().toLowerCase()
    if (!query) return sortedCores
    return sortedCores.filter((core) => {
      const catalogName = data.catalogs.find((catalog) => catalog.id === core.catalog_id)?.name ?? ""
      return `${core.name} ${core.description} ${catalogName}`.toLowerCase().includes(query)
    })
  }, [data.catalogs, search, sortedCores])

  const visibleCatalogs = useMemo(() => {
    const query = search.trim().toLowerCase()
    if (!query) return sortedCatalogs
    return sortedCatalogs.filter((catalog) =>
      `${catalog.name} ${catalog.description}`.toLowerCase().includes(query)
    )
  }, [search, sortedCatalogs])

  const selectedCore = mode === "cores"
    ? data.astralCores.find((core) => core.id === selectedId)
    : undefined
  const selectedCatalog = mode === "catalogs"
    ? data.catalogs.find((catalog) => catalog.id === selectedId)
    : undefined

  const corePerkOptions = useMemo<AssociationOption[]>(() => data.perks.map((perk) => ({
    id: perk.id,
    label: `${perk.icon || "◇"} ${perk.name}`,
    detail: `Tier ${perk.tier} · ${perk.perk_type}${perk.astral_core_id ? ` · Core: ${data.astralCores.find((core) => core.id === perk.astral_core_id)?.name ?? "Asignado"}` : " · Sin Core"}`,
  })), [coreForm.id, data.astralCores, data.perks])

  const catalogModuleOptions = useMemo<AssociationOption[]>(() => [...data.modules].sort((a, b) => {
    if (a.tier !== b.tier) return a.tier - b.tier
    const typeOrder: Record<string, number> = { effect: 0, range: 1, special: 2 }
    if (moduleSort === "type") { const ac = data.catalogs.find((c) => !c.is_central && c.name.toLowerCase() !== "abismo" && (c.modules ?? []).includes(a.id))?.name ?? "~"; const bc = data.catalogs.find((c) => !c.is_central && c.name.toLowerCase() !== "abismo" && (c.modules ?? []).includes(b.id))?.name ?? "~"; return (typeOrder[a.module_type] ?? 9) - (typeOrder[b.module_type] ?? 9) || ac.localeCompare(bc) || a.name.localeCompare(b.name) }
    if (moduleSort === "catalog") { const ac = data.catalogs.find((c) => !c.is_central && c.name.toLowerCase() !== "abismo" && (c.modules ?? []).includes(a.id))?.name ?? "~"; const bc = data.catalogs.find((c) => !c.is_central && c.name.toLowerCase() !== "abismo" && (c.modules ?? []).includes(b.id))?.name ?? "~"; return ac.localeCompare(bc) || (typeOrder[a.module_type] ?? 9) - (typeOrder[b.module_type] ?? 9) || a.name.localeCompare(b.name) }
    return a.name.localeCompare(b.name)
  }).map((module) => ({
    id: module.id,
    label: module.name,
    icon: module.icon,
    module,
    detail: `Tier ${module.tier} · ${module.module_type}${(data.catalogs.filter((catalog) => !catalog.is_central && catalog.name.toLowerCase() !== "abismo" && (catalog.modules ?? []).includes(module.id)).map((catalog) => catalog.name).join(", ") ? ` · Actual: ${data.catalogs.filter((catalog) => !catalog.is_central && catalog.name.toLowerCase() !== "abismo" && (catalog.modules ?? []).includes(module.id)).map((catalog) => catalog.name).join(", ")}` : " · Sin constelación")}${module.status === "hidden" ? " · oculto" : ""}`,
  })), [data.catalogs, data.modules, moduleSort])

  const catalogPerkOptions = useMemo<AssociationOption[]>(() => data.perks.map((perk) => ({
    id: perk.id,
    label: `${perk.icon || "◇"} ${perk.name}`,
    detail: `Tier ${perk.tier} · ${perk.perk_type}${perk.astral_core_id ? ` · Core: ${data.astralCores.find((core) => core.id === perk.astral_core_id)?.name ?? "Asignado"}` : " · Sin Core"}`,
  })), [data.astralCores, data.perks])

  const creationModuleSlots = useMemo<GridSlot[]>(() => [
    ...coreForm.creationModuleIds.map((moduleId, index) => {
      const module = data.modules.find((item) => item.id === moduleId)
      if (!module) return null
      return {
        id: `core-${coreForm.id}-creation-${index}`,
        skill_id: coreForm.id,
        module_id: module.id,
        position: index,
        sp_cost: module.tier,
        module,
      }
    }),
    null,
  ], [coreForm.id, coreForm.creationModuleIds, data.modules])

  const unlockModuleSlots = useMemo<GridSlot[]>(() => [
    ...coreForm.unlockModuleIds.map((moduleId, index) => {
      const module = data.modules.find((item) => item.id === moduleId)
      if (!module) return null
      return {
        id: `core-${coreForm.id}-unlock-${index}`,
        skill_id: coreForm.id,
        module_id: module.id,
        position: index,
        sp_cost: module.tier,
        module,
      }
    }),
    null,
  ], [coreForm.id, coreForm.unlockModuleIds, data.modules])

  const selectedCoreCatalog = sortedCatalogs.find((catalog) => catalog.id === coreForm.catalogId)

  useEffect(() => {
    if (!constellationMenuOpen) return
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!constellationPickerRef.current?.contains(event.target as Node)) {
        setConstellationMenuOpen(false)
      }
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setConstellationMenuOpen(false)
    }
    document.addEventListener("pointerdown", closeOnOutsideClick)
    document.addEventListener("keydown", closeOnEscape)
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick)
      document.removeEventListener("keydown", closeOnEscape)
    }
  }, [constellationMenuOpen])

  const coreDraftSnapshot = JSON.stringify(coreForm)
  const catalogDraftSnapshot = JSON.stringify(catalogForm)
  useEffect(() => {
    if (!isNew && !selectedId) return
    const type = mode === "cores" ? "astral_core" : "catalog"
    const originId = isNew ? null : selectedId
    const activeSnapshot = mode === "cores" ? coreDraftSnapshot : catalogDraftSnapshot
    if (activeSnapshot === cleanSnapshotRef.current) return
    const payload = mode === "cores" ? { form: coreForm } : { form: catalogForm }
    latestDraftRef.current = { type, originId, payload }
    if (draftTimerRef.current) clearTimeout(draftTimerRef.current)
    draftTimerRef.current = setTimeout(async () => {
      try {
        await saveDraft(type, userId, originId, payload)
        if (latestDraftRef.current?.payload === payload) latestDraftRef.current = null
        const [coreDrafts, catalogDrafts] = await Promise.all([listDraftsOfType("astral_core", userId), listDraftsOfType("catalog", userId)])
        setDrafts([...coreDrafts, ...catalogDrafts])
      } catch (error) {
        console.warn("Could not autosave Astral Core Studio draft", error)
      }
    }, 650)
    return () => { if (draftTimerRef.current) clearTimeout(draftTimerRef.current) }
  }, [coreDraftSnapshot, catalogDraftSnapshot, mode, selectedId, isNew, userId])

  function flushPendingDraft() {
    if (draftTimerRef.current) {
      clearTimeout(draftTimerRef.current)
      draftTimerRef.current = null
    }
    const pending = latestDraftRef.current
    if (!pending) return
    latestDraftRef.current = null
    void saveDraft(pending.type, userId, pending.originId, pending.payload)
      .then(async () => {
        const [coreDrafts, catalogDrafts] = await Promise.all([listDraftsOfType("astral_core", userId), listDraftsOfType("catalog", userId)])
        setDrafts([...coreDrafts, ...catalogDrafts])
      })
      .catch((error) => console.warn("Could not flush local studio draft", error))
  }

  function chooseMode(nextMode: StudioMode) {
    flushPendingDraft()
    setConstellationMenuOpen(false)
    setModulePickerIndex(null)
    setModulePickerTarget(null)
    setMode(nextMode)
    setSelectedId(null)
    setIsNew(false)
    setSearch("")
    setSaveError(null)
    setNotice(null)
  }

  function selectCore(core: AstralCore) {
    flushPendingDraft()
    setConstellationMenuOpen(false)
    setModulePickerIndex(null)
    setModulePickerTarget(null)
    setSelectedId(core.id)
    setIsNew(false)
    const draft = drafts.find((item) => item.type === "astral_core" && item.published_id === core.id)
    const nextForm = draft ? (draft.payload as { form: CoreForm }).form : coreToForm(core, data.perks)
    setCoreForm(nextForm)
    cleanSnapshotRef.current = JSON.stringify(nextForm)
    setSaveError(null)
    setNotice(null)
    setConfirmDelete(false)
  }

  function selectCatalog(catalog: Catalog) {
    flushPendingDraft()
    setConstellationMenuOpen(false)
    setModulePickerIndex(null)
    setModulePickerTarget(null)
    setSelectedId(catalog.id)
    setIsNew(false)
    const draft = drafts.find((item) => item.type === "catalog" && item.published_id === catalog.id)
    const nextForm = draft ? (draft.payload as { form: CatalogForm }).form : catalogToForm(catalog)
    setCatalogForm(nextForm)
    cleanSnapshotRef.current = JSON.stringify(nextForm)
    setSaveError(null)
    setNotice(null)
    setConfirmDelete(false)
  }

  function createNew() {
    flushPendingDraft()
    setConstellationMenuOpen(false)
    setModulePickerIndex(null)
    setModulePickerTarget(null)
    setSelectedId(null)
    setIsNew(true)
    setSaveError(null)
    setNotice(null)
    setConfirmDelete(false)
    if (mode === "cores") {
      const draft = drafts.find((item) => item.type === "astral_core" && item.published_id === null)
      const nextForm = draft ? (draft.payload as { form: CoreForm }).form : emptyCoreForm()
      setCoreForm(nextForm)
      cleanSnapshotRef.current = JSON.stringify(nextForm)
    } else {
      const draft = drafts.find((item) => item.type === "catalog" && item.published_id === null)
      const nextForm = draft ? (draft.payload as { form: CatalogForm }).form : emptyCatalogForm()
      setCatalogForm(nextForm)
      cleanSnapshotRef.current = JSON.stringify(nextForm)
    }
  }

  function chooseRewardModule(module: Module) {
    if (modulePickerIndex === null || modulePickerTarget === null) return
    const selectedIds = modulePickerTarget === "creation"
      ? coreForm.creationModuleIds
      : coreForm.unlockModuleIds
    const alreadySelectedAt = selectedIds.indexOf(module.id)
    // Each reward list can contain a module only once. Keeping the picker open
    // leaves the selected state visible and avoids silently replacing a slot.
    if (alreadySelectedAt !== -1 && alreadySelectedAt !== modulePickerIndex) return

    setCoreForm((form) => {
      const field = modulePickerTarget === "creation" ? "creationModuleIds" : "unlockModuleIds"
      const next = [...form[field]]
      next[modulePickerIndex] = module.id
      return { ...form, [field]: next.filter(Boolean) }
    })
    setModulePickerIndex(null)
    setModulePickerTarget(null)
  }

  function removeCreationModule(index: number) {
    setCoreForm((form) => ({
      ...form,
      creationModuleIds: form.creationModuleIds.filter((_, itemIndex) => itemIndex !== index),
    }))
  }

  function removeUnlockModule(index: number) {
    setCoreForm((form) => ({
      ...form,
      unlockModuleIds: form.unlockModuleIds.filter((_, itemIndex) => itemIndex !== index),
    }))
  }

  function updateTierUpgrade(tier: number, index: number, patch: Partial<StatUpgrade>) {
    setCoreForm((previous) => {
      const key = String(tier)
      const current = previous.statUpgrades[key] ?? []
      const next = current.map((upgrade, upgradeIndex) =>
        upgradeIndex === index ? { ...upgrade, ...patch } : upgrade
      )
      return { ...previous, statUpgrades: { ...previous.statUpgrades, [key]: next } }
    })
  }

  function addTierUpgrade(tier: number) {
    setCoreForm((previous) => {
      const key = String(tier)
      return {
        ...previous,
        statUpgrades: {
          ...previous.statUpgrades,
          [key]: [...(previous.statUpgrades[key] ?? []), { stat: "any", value: 1 }],
        },
      }
    })
  }

  function removeTierUpgrade(tier: number, index: number) {
    setCoreForm((previous) => {
      const key = String(tier)
      const next = (previous.statUpgrades[key] ?? []).filter((_, i) => i !== index)
      const statUpgrades = { ...previous.statUpgrades }
      if (next.length === 0) delete statUpgrades[key]
      else statUpgrades[key] = next
      return { ...previous, statUpgrades }
    })
  }

  async function refreshSharedStores() {
    invalidateAdminStudioCaches()
    try {
      await Promise.all([
        loadCatalogStore(true),
        loadModuleStore(true),
        loadPerkStore(true),
      ])
    } catch (error) {
      console.warn("Could not refresh one or more shared stores", error)
    }
  }

  async function handleSaveCore() {
    if (!coreForm.name.trim()) {
      setSaveError("El nombre del Astral Core es obligatorio.")
      return
    }

    const existing = data.astralCores.find((core) => core.id === coreForm.id)
    const parsedSortOrder = coreForm.sortOrder.trim() === "" ? null : Number(coreForm.sortOrder)
    if (parsedSortOrder !== null && !Number.isFinite(parsedSortOrder)) {
      setSaveError("El orden debe ser un número válido.")
      return
    }

    if (draftTimerRef.current) clearTimeout(draftTimerRef.current)
    latestDraftRef.current = null
    setSaving(true)
    setSaveError(null)
    setNotice(null)
    try {
      await saveAdminAstralCore({
        id: coreForm.id,
        created_by: existing?.created_by ?? "system",
        creator_tag: existing?.creator_tag ?? session?.user.email ?? null,
        name: coreForm.name.trim(),
        description: coreForm.description,
        catalog_id: coreForm.catalogId || null,
        icon: coreForm.icon.trim() || null,
        sort_order: parsedSortOrder,
        unlock_rewards: coreForm.unlockRewards.trim() || null,
        unlock_rewards_config: { creation_module_ids: coreForm.creationModuleIds, unlock_module_ids: coreForm.unlockModuleIds, unlock_perk_id: coreForm.unlockPerkId || null },
        stat_upgrades: Object.fromEntries(
          Object.entries(coreForm.statUpgrades).filter(([, upgrades]) => upgrades.length > 0)
        ),
      })

      const previouslyAssigned = data.perks
        .filter((perk) => perk.astral_core_id === coreForm.id)
        .map((perk) => perk.id)
      await saveCorePerkAssignments(coreForm.id, coreForm.perkIds, previouslyAssigned)

      await clearDraftForOrigin("astral_core", userId, isNew ? null : coreForm.id)
      latestDraftRef.current = null
      cleanSnapshotRef.current = JSON.stringify(coreForm)
      const fresh = await refreshData()
      setDrafts((items) => items.filter((draft) => !(draft.type === "astral_core" && draft.published_id === (isNew ? null : coreForm.id))))
      const saved = fresh.astralCores.find((core) => core.id === coreForm.id)
      if (saved) setCoreForm(coreToForm(saved, fresh.perks))
      setSelectedId(coreForm.id)
      setIsNew(false)
      setNotice("Astral Core guardado correctamente.")
      await refreshSharedStores()
    } catch (error) {
      console.error("Failed to save Astral Core", error)
      void saveDraft("astral_core", userId, isNew ? null : coreForm.id, { form: coreForm })
        .then(() => listDraftsOfType("astral_core", userId).then((items) => setDrafts((current) => [...current.filter((draft) => draft.type !== "astral_core"), ...items])))
        .catch((draftError) => console.warn("Could not preserve failed Core save as draft", draftError))
      setSaveError(error instanceof Error ? error.message : "No se pudo guardar el Astral Core.")
    } finally {
      setSaving(false)
    }
  }

  async function handleSaveCatalog() {
    if (!catalogForm.name.trim()) {
      setSaveError("El nombre de la constelación es obligatorio.")
      return
    }

    const existing = data.catalogs.find((catalog) => catalog.id === catalogForm.id)
    const parsedPosition = (catalogForm.isCentral || catalogForm.name.trim().toLowerCase() === "abismo") ? null : (catalogForm.alignmentPosition.trim() === "" ? null : Number(catalogForm.alignmentPosition))
    if (parsedPosition !== null && (!Number.isInteger(parsedPosition) || parsedPosition < 1 || parsedPosition > 6)) {
      setSaveError("La posición debe ser un número entero entre 1 y 6.")
      return
    }

    if (parsedPosition !== null && data.catalogs.some((catalog) => catalog.id !== catalogForm.id && !catalog.is_central && catalog.alignment_position === parsedPosition)) {
      setSaveError(`La posición ${parsedPosition} ya está ocupada por otra constelación.`)
      return
    }

    if (draftTimerRef.current) clearTimeout(draftTimerRef.current)
    latestDraftRef.current = null
    setSaving(true)
    setSaveError(null)
    setNotice(null)
    try {
      const abyssal = Boolean(existing?.is_central) || existing?.name.trim().toLowerCase() === "abismo" || catalogForm.isCentral || catalogForm.name.trim().toLowerCase() === "abismo"
      const chosenModuleIds = Array.from(new Set(catalogForm.moduleIds))
      await saveAdminCatalog({
        id: catalogForm.id,
        created_by: existing?.created_by ?? "system",
        creator_tag: existing?.creator_tag ?? session?.user.email ?? null,
        name: catalogForm.name.trim(),
        description: catalogForm.description,
        modules: abyssal ? Array.from(new Set(data.modules.map((module) => module.id))) : chosenModuleIds,
        perks: Array.from(new Set(catalogForm.perkIds)),
        color: catalogForm.color || null,
        icon: catalogForm.icon || null,
        alignment_position: parsedPosition,
        is_central: catalogForm.isCentral || abyssal,
        alignments: existing?.alignments ?? [],
      })
      if (!abyssal) await moveModulesIntoCatalog(catalogForm.id, chosenModuleIds, data.catalogs)
      const abyssalCatalogs = data.catalogs.some((catalog) => catalog.is_central || catalog.name.trim().toLowerCase() === "abismo") ? data.catalogs : []
      if (abyssalCatalogs.length) { await syncAbyssalCatalogModules(data.modules.map((module) => module.id), abyssalCatalogs) }
      await clearDraftForOrigin("catalog", userId, isNew ? null : catalogForm.id)
      latestDraftRef.current = null
      setDrafts((items) => items.filter((draft) => !(draft.type === "catalog" && draft.published_id === (isNew ? null : catalogForm.id))))

      cleanSnapshotRef.current = JSON.stringify(catalogForm)
      const fresh = await refreshData()
      const saved = fresh.catalogs.find((catalog) => catalog.id === catalogForm.id)
      if (saved) setCatalogForm(catalogToForm(saved))
      setSelectedId(catalogForm.id)
      setIsNew(false)
      setNotice("Constelación guardada correctamente.")
      await refreshSharedStores()
    } catch (error) {
      console.error("Failed to save constellation", error)
      void saveDraft("catalog", userId, isNew ? null : catalogForm.id, { form: catalogForm })
        .then(() => listDraftsOfType("catalog", userId).then((items) => setDrafts((current) => [...current.filter((draft) => draft.type !== "catalog"), ...items])))
        .catch((draftError) => console.warn("Could not preserve failed catalog save as draft", draftError))
      setSaveError(error instanceof Error ? error.message : "No se pudo guardar la constelación.")
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete() {
    if (!selectedId || isNew) return
    if (draftTimerRef.current) clearTimeout(draftTimerRef.current)
    latestDraftRef.current = null
    setSaving(true)
    setSaveError(null)
    setNotice(null)
    try {
      if (mode === "cores") {
        await deleteAdminAstralCore(selectedId)
        await clearDraftForOrigin("astral_core", userId, selectedId)
      } else {
        await deleteAdminCatalog(selectedId)
        await clearDraftForOrigin("catalog", userId, selectedId)
      }
      await refreshData()
      setDrafts((items) => items.filter((draft) => draft.published_id !== selectedId))
      setSelectedId(null)
      setIsNew(false)
      setConfirmDelete(false)
      setNotice(mode === "cores" ? "Astral Core eliminado." : "Constelación eliminada.")
      await refreshSharedStores()
    } catch (error) {
      console.error("Failed to delete studio entry", error)
      setSaveError(error instanceof Error ? error.message : "No se pudo eliminar el registro.")
    } finally {
      setSaving(false)
    }
  }

  if (sessionLoading || (loading && session && isAdminSession(session))) {
    return (
      <main className="catalog-browser astral-core-studio">
        <div className="item-list-state">Cargando Astral Core Studio…</div>
      </main>
    )
  }

  if (!session || !isAdminSession(session)) return <Navigate to="/studio" replace />

  if (loadError) {
    return (
      <main className="catalog-browser astral-core-studio">
        <header className="catalog-browser-header">
          <h1>Astral Core Studio</h1>
          <p>Administración de constelaciones y Astral Cores.</p>
        </header>
        <div className="acs-state acs-state--error">
          <strong>No se pudieron cargar los datos.</strong>
          <span>{loadError}</span>
          <button type="button" onClick={() => window.location.reload()}>Reintentar</button>
        </div>
      </main>
    )
  }

  const listItems = mode === "cores" ? visibleCores : visibleCatalogs
  const hasSelection = isNew || (mode === "cores" ? Boolean(selectedCore) : Boolean(selectedCatalog))

  return (
    <main className="catalog-browser astral-core-studio">
      <header className="catalog-browser-header">
        <div className="acs-eyebrow">ADMINISTRATION WORKSPACE</div>
        <h1>Astral Core Studio</h1>
        <p>Gestiona constelaciones, Astral Cores, progresión y asociaciones de contenido.</p>
      </header>

      <div className="acs-mode-switch" role="tablist" aria-label="Tipo de contenido">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "cores"}
          className={mode === "cores" ? "is-active" : ""}
          onClick={() => chooseMode("cores")}
        >
          Astral Cores <span>{data.astralCores.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "catalogs"}
          className={mode === "catalogs" ? "is-active" : ""}
          onClick={() => chooseMode("catalogs")}
        >
          Constelaciones <span>{data.catalogs.length}</span>
        </button>
      </div>

      <div className="catalog-browser-layout acs-layout">
        <section className="catalog-browser-left acs-sidebar">
          <div className="acs-search-wrap">
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={mode === "cores" ? "Buscar Astral Cores…" : "Buscar constelaciones…"}
              aria-label="Buscar"
            />
          </div>

          <button type="button" className="studio-add-btn" onClick={createNew}>
            {mode === "cores" ? "+ Nuevo Astral Core" : "+ Nueva constelación"}
          </button>

          <div className="acs-list-summary">
            {listItems.length} {mode === "cores" ? "Astral Cores" : "constelaciones"}
          </div>

          <div className="acs-list">
            {mode === "cores" ? visibleCores.map((core) => {
              const catalog = data.catalogs.find((item) => item.id === core.catalog_id)
              const isSelected = !isNew && selectedId === core.id
              return (
                <button
                  type="button"
                  key={core.id}
                  className={`acs-list-item${isSelected ? " is-selected" : ""}`}
                  onClick={() => selectCore(core)}
                >
                  <ModuleIcon icon={core.icon || "◆"} alt={core.name} size={34} />
                  <span className="acs-list-copy">
                    <strong>{core.name}</strong>
                    <small>{catalog?.name ?? "Sin constelación"}</small>
                  </span>
                </button>
              )
            }) : visibleCatalogs.map((catalog) => {
              const coreCount = data.astralCores.filter((core) => core.catalog_id === catalog.id).length
              const isSelected = !isNew && selectedId === catalog.id
              return (
                <button
                  type="button"
                  key={catalog.id}
                  className={`acs-list-item${isSelected ? " is-selected" : ""}`}
                  onClick={() => selectCatalog(catalog)}
                >
                  <ModuleIcon icon={(catalog as Catalog & { icon?: string }).icon || "✦"} alt={catalog.name} size={34} />
                  <span className="acs-list-copy">
                    <strong>{catalog.name}</strong>
                    <small>{coreCount} Cores · {(catalog.modules ?? []).length} módulos</small>
                  </span>
                </button>
              )
            })}
            {listItems.length === 0 && (
              <div className="acs-empty-list">
                {search ? "No se encontraron resultados." : "Todavía no hay registros."}
              </div>
            )}
          </div>
        </section>

        <section className="catalog-browser-right acs-editor-panel">
          {!hasSelection ? (
            <div className="detail-panel is-empty acs-empty-editor">
              <span className="acs-empty-symbol">✧</span>
              <h2>Selecciona un registro</h2>
              <p>Elige un Astral Core o una constelación, o crea uno nuevo para editar su configuración.</p>
            </div>
          ) : mode === "cores" ? (
            <div className="acs-form">
              <div className="acs-form-header">
                <div>
                  <span className="acs-section-kicker">CORE DEFINITION</span>
                  <h2>{isNew ? "Nuevo Astral Core" : "Editar Astral Core"}</h2>
                </div>
                <span className="acs-id" title={coreForm.id}>{coreForm.id.slice(0, 8)}…</span>
              </div>

              {saveError && <div className="acs-alert acs-alert--error">{saveError}</div>}
              {notice && <div className="acs-alert acs-alert--success">{notice}</div>}

              <div className="acs-form-grid acs-form-grid--core">
                <div className="acs-field acs-field--icon">
                  <span>Icono</span>
                  <IconUploader
                    value={coreForm.icon}
                    onChange={(value) => setCoreForm((form) => ({ ...form, icon: value }))}
                    size={56}
                  />
                </div>
                <label className="acs-field acs-field--wide">
                  <span>Nombre</span>
                  <input type="text" value={coreForm.name} onChange={(event) => setCoreForm((form) => ({ ...form, name: event.target.value }))} placeholder="Nombre del Astral Core" />
                </label>
                <div className="acs-field acs-field--wide">
                  <span>Constelación</span>
                  <div className="acs-constellation-picker" ref={constellationPickerRef}>
                    <button
                      type="button"
                      className="acs-constellation-trigger"
                      aria-haspopup="listbox"
                      aria-expanded={constellationMenuOpen}
                      onClick={() => setConstellationMenuOpen((open) => !open)}
                    >
                      {selectedCoreCatalog && (
                        <ModuleIcon
                          icon={(selectedCoreCatalog as Catalog & { icon?: string }).icon || "✦"}
                          alt=""
                          size={26}
                        />
                      )}
                      <span className="acs-constellation-current-label">
                        {selectedCoreCatalog?.name ?? "Sin constelación"}
                      </span>
                      <span className="acs-constellation-chevron" aria-hidden="true">▾</span>
                    </button>
                    {constellationMenuOpen && (
                      <div className="acs-constellation-menu" role="listbox" aria-label="Seleccionar constelación">
                        <button
                          type="button"
                          role="option"
                          aria-selected={!coreForm.catalogId}
                          className={!coreForm.catalogId ? "is-selected" : ""}
                          onClick={() => {
                            setCoreForm((form) => ({ ...form, catalogId: "" }))
                            setConstellationMenuOpen(false)
                          }}
                        >
                          <span className="acs-constellation-option-placeholder">◇</span>
                          <span>Sin constelación</span>
                        </button>
                        {sortedCatalogs.map((catalog) => (
                          <button
                            type="button"
                            role="option"
                            aria-selected={coreForm.catalogId === catalog.id}
                            key={catalog.id}
                            className={coreForm.catalogId === catalog.id ? "is-selected" : ""}
                            onClick={() => {
                              setCoreForm((form) => ({ ...form, catalogId: catalog.id }))
                              setConstellationMenuOpen(false)
                            }}
                          >
                            <ModuleIcon
                              icon={(catalog as Catalog & { icon?: string }).icon || "✦"}
                              alt=""
                              size={26}
                            />
                            <span>{catalog.name}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                <label className="acs-field">
                  <span>Orden de aparición</span>
                  <input type="number" value={coreForm.sortOrder} onChange={(event) => setCoreForm((form) => ({ ...form, sortOrder: event.target.value }))} placeholder="Automático" />
                </label>
              </div>

              <label className="acs-field acs-field--block">
                <span>Descripción</span>
                <RichTextEditor value={coreForm.description} onChange={(value) => setCoreForm((form) => ({ ...form, description: value }))} placeholder="Describe la identidad y especialidad de este Core…" minHeight={120} />
              </label>

              <section className="acs-subsection acs-unlock-section">
                <div className="acs-subsection-heading"><div><span className="acs-section-kicker">UNLOCK REWARDS</span><h3>En creación de personaje</h3></div></div>
                <p className="acs-association-help">Módulos adicionales que se desbloquean automáticamente al crear un personaje con este Core.</p>
                <div className="acs-unlock-slot-field">
                  <span className="acs-row-label">Módulos iniciales</span>
                  <SlotGrid
                    slots={creationModuleSlots}
                    mode="edit"
                    flat
                    onSlotClick={(index) => {
                      setModulePickerTarget("creation")
                      setModulePickerIndex(index)
                    }}
                    onSlotRemove={removeCreationModule}
                  />
                </div>
                <div className="acs-subsection-heading"><div><span className="acs-section-kicker">UNLOCK</span><h3>En desbloqueo</h3></div></div>
                <p className="acs-association-help">Contenido concedido al desbloquear este Astral Core.</p>
                <div className="acs-unlock-slot-field">
                  <span className="acs-row-label">Módulos al desbloquear</span>
                  <SlotGrid
                    slots={unlockModuleSlots}
                    mode="edit"
                    onSlotClick={(index) => {
                      setModulePickerTarget("unlock")
                      setModulePickerIndex(index)
                    }}
                    onSlotRemove={removeUnlockModule}
                  />
                </div>
                <label className="acs-field acs-field--block acs-unlock-description">
                  <span>Descripción de recompensas de desbloqueo</span>
                  <RichTextEditor
                    value={coreForm.unlockRewards}
                    onChange={(value) => setCoreForm((form) => ({ ...form, unlockRewards: value }))}
                    placeholder="Describe las recompensas de este desbloqueo…"
                    minHeight={100}
                  />
                </label>
                <label className="acs-field acs-field--block"><span>Perk al desbloquear</span><select value={coreForm.unlockPerkId} onChange={(event) => setCoreForm((form) => ({ ...form, unlockPerkId: event.target.value }))}><option value="">— Ninguno —</option>{data.perks.map((perk) => <option key={perk.id} value={perk.id}>{perk.name}{perk.astral_core_id ? ` · ${data.astralCores.find((core) => core.id === perk.astral_core_id)?.name ?? "Asignado"}` : " · Sin Core"}</option>)}</select></label>
              </section>

              <section className="acs-subsection">
                <div className="acs-subsection-heading">
                  <div>
                    <span className="acs-section-kicker">PROGRESSION</span>
                    <h3>Árbol de estadísticas</h3>
                  </div>
                  <span className="acs-muted">Mejoras por tier</span>
                </div>
                <div className="acs-tier-grid">
                  {[1, 2, 3, 4, 5].map((tier) => {
                    const upgrades = coreForm.statUpgrades[String(tier)] ?? []
                    return (
                      <div className="acs-tier-card" key={tier}>
                        <div className="acs-tier-card-header">
                          <strong>Tier {tier}</strong>
                          <button type="button" onClick={() => addTierUpgrade(tier)}>+ Añadir</button>
                        </div>
                        {upgrades.length === 0 ? (
                          <p className="acs-tier-empty">Sin mejoras</p>
                        ) : upgrades.map((upgrade, index) => (
                          <div className="acs-upgrade-row" key={`${tier}-${index}`}>
                            <select
                              value={upgrade.stat}
                              onChange={(event) => updateTierUpgrade(tier, index, { stat: event.target.value as StatUpgrade["stat"] })}
                              aria-label={`Stat para tier ${tier}`}
                            >
                              {STAT_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                            </select>
                            <input
                              type="number"
                              value={upgrade.value}
                              onChange={(event) => updateTierUpgrade(tier, index, { value: Number(event.target.value) })}
                              aria-label={`Valor para tier ${tier}`}
                            />
                            <button type="button" className="acs-remove-row" onClick={() => removeTierUpgrade(tier, index)} aria-label="Eliminar mejora">×</button>
                          </div>
                        ))}
                      </div>
                    )
                  })}
                </div>
              </section>

              <AssociationPicker
                title="Perks asociados a este Core"
                help="Estos perks aparecen al abrir el Astral Core. Un perk seleccionado se moverá desde cualquier otro Core al guardar."
                options={corePerkOptions}
                selectedIds={coreForm.perkIds}
                onToggle={(id) => setCoreForm((form) => ({ ...form, perkIds: toggleId(form.perkIds, id) }))}
                search={perkSearch}
                onSearch={setPerkSearch}
                emptyMessage="No hay perks que coincidan con la búsqueda."
              />

              <footer className="acs-form-footer">
                {!isNew && <button type="button" className="acs-delete-btn" onClick={() => setConfirmDelete(true)}>Eliminar Core</button>}
                <button type="button" className="acs-save-btn" onClick={handleSaveCore} disabled={saving}>{saving ? "Guardando…" : "Guardar Core"}</button>
              </footer>
            </div>
          ) : (
            <div className="acs-form">
              <div className="acs-form-header">
                <div>
                  <span className="acs-section-kicker">CONSTELLATION DEFINITION</span>
                  <h2>{isNew ? "Nueva constelación" : "Editar constelación"}</h2>
                </div>
                <span className="acs-id" title={catalogForm.id}>{catalogForm.id.slice(0, 8)}…</span>
              </div>

              {saveError && <div className="acs-alert acs-alert--error">{saveError}</div>}
              {notice && <div className="acs-alert acs-alert--success">{notice}</div>}

              <div className="acs-form-grid">
                <label className="acs-field acs-field--wide">
                  <span>Nombre</span>
                  <input type="text" value={catalogForm.name} onChange={(event) => setCatalogForm((form) => ({ ...form, name: event.target.value }))} placeholder="Nombre de la constelación" />
                </label>
                <label className="acs-field">
                  <span>Icono de constelación</span>
                  <IconUploader value={catalogForm.icon || "✦"} onChange={(value) => setCatalogForm((form) => ({ ...form, icon: value }))} size={44} />
                </label>
                <label className="acs-field">
                  <span>Color de constelación</span>
                  <div className="acs-color-control">
                    <input type="color" value={catalogForm.color || "#7aa2f7"} onChange={(event) => setCatalogForm((form) => ({ ...form, color: event.target.value }))} />
                    <code>{catalogForm.color}</code>
                  </div>
                </label>
                <label className="acs-field">
                  <span>Posición de alineamiento (1–6)</span>
                  <select value={catalogForm.alignmentPosition} disabled={catalogForm.isCentral || catalogForm.name.trim().toLowerCase() === "abismo"} onChange={(event) => setCatalogForm((form) => ({ ...form, alignmentPosition: event.target.value }))}>
                    <option value="">— Sin posición —</option>
                    {[1, 2, 3, 4, 5, 6].map((position) => <option key={position} value={String(position)}>{position}{data.catalogs.some((item) => item.id !== catalogForm.id && !item.is_central && item.alignment_position === position) ? " · ocupada" : ""}</option>)}
                  </select>
                  <small className="acs-field-help">Posición lineal: 3 queda junto a 2 y 4, a distancia 2 de 1 y 5, y en el extremo opuesto de 6. Cada posición solo puede pertenecer a una constelación.</small>
                </label>
              </div>

              <label className="acs-field acs-field--block">
                <span>Descripción</span>
                <RichTextEditor value={catalogForm.description} onChange={(value) => setCatalogForm((form) => ({ ...form, description: value }))} placeholder="Describe la constelación…" minHeight={120} />
              </label>

              <div className="acs-inline-options">
                <label className="acs-checkbox-card">
                  <input type="checkbox" checked={catalogForm.isCentral} onChange={(event) => setCatalogForm((form) => ({ ...form, isCentral: event.target.checked }))} />
                  <span><strong>Catálogo central</strong><small>Se excluye de la rueda de constelaciones.</small></span>
                </label>
              </div>

              <div className="acs-module-sort-row">
                <span>Orden de módulos</span>
                <SortToggle modes={[{ key: "type", label: "Tipo" }, { key: "catalog", label: "Catálogo" }, { key: "alpha", label: "Alfabético" }]} currentKey={moduleSort} onChange={setModuleSort} />
              </div>
              <AssociationPicker
                title="Módulos de la constelación"
                help={(catalogForm.isCentral || catalogForm.name.trim().toLowerCase() === "abismo") ? "Abismo es un catálogo especial: contiene una copia de todos los módulos y no los retira de sus constelaciones originales." : "Los módulos asignados a otras constelaciones siguen visibles aquí. Al guardar, su asociación normal se moverá a esta constelación; Abismo conserva siempre su copia."}
                options={catalogModuleOptions}
                catalogContext={data.catalogs.find((catalog) => catalog.id === catalogForm.id)}
                selectedIds={catalogForm.moduleIds}
                onToggle={(id) => setCatalogForm((form) => ({ ...form, moduleIds: toggleId(form.moduleIds, id) }))}
                search={moduleSearch}
                onSearch={setModuleSearch}
                emptyMessage="No hay módulos que coincidan con la búsqueda."
              />

              <AssociationPicker
                title="Perks del catálogo"
                help="Esta lista mantiene la asociación almacenada en catalogs.perks. La relación visible bajo cada Core se administra desde el editor de Astral Cores."
                options={catalogPerkOptions}
                selectedIds={catalogForm.perkIds}
                onToggle={(id) => setCatalogForm((form) => ({ ...form, perkIds: toggleId(form.perkIds, id) }))}
                search={catalogPerkSearch}
                onSearch={setCatalogPerkSearch}
                emptyMessage="No hay perks que coincidan con la búsqueda."
              />

              <footer className="acs-form-footer">
                <span className="acs-footer-hint">{data.astralCores.filter((core) => core.catalog_id === catalogForm.id).length} Astral Cores vinculados</span>
                {!isNew && <button type="button" className="acs-delete-btn" onClick={() => setConfirmDelete(true)}>Eliminar constelación</button>}
                <button type="button" className="acs-save-btn" onClick={handleSaveCatalog} disabled={saving}>{saving ? "Guardando…" : "Guardar constelación"}</button>
              </footer>
            </div>
          )}
        </section>
      </div>

      {confirmDelete && (
        <div className="acs-confirm-backdrop" role="presentation">
          <div className="acs-confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="acs-confirm-title">
            <span className="acs-section-kicker">CONFIRM ACTION</span>
            <h2 id="acs-confirm-title">¿Eliminar {mode === "cores" ? "este Astral Core" : "esta constelación"}?</h2>
            <p>
              {mode === "cores"
                ? "Los perks vinculados quedarán sin Astral Core. Esta acción no se puede deshacer."
                : "Los Astral Cores vinculados quedarán sin constelación y se perderán las asociaciones del catálogo. Esta acción no se puede deshacer."}
            </p>
            <div className="acs-confirm-actions">
              <button type="button" onClick={() => setConfirmDelete(false)} disabled={saving}>Cancelar</button>
              <button type="button" className="acs-confirm-danger" onClick={handleDelete} disabled={saving}>{saving ? "Eliminando…" : "Sí, eliminar"}</button>
            </div>
          </div>
        </div>
      )}

      {modulePickerIndex !== null && modulePickerTarget !== null && (
        <ModulePickerModal
          selectedIds={modulePickerTarget === "creation" ? coreForm.creationModuleIds : coreForm.unlockModuleIds}
          sortMode={moduleSort as "type" | "catalog" | "alpha"}
          onPick={chooseRewardModule}
          onClose={() => {
            setModulePickerIndex(null)
            setModulePickerTarget(null)
          }}
        />
      )}
    </main>
  )
}

function toggleId(values: string[], id: string): string[] {
  return values.includes(id) ? values.filter((value) => value !== id) : [...values, id]
}

function AssociationPicker({
  title,
  help,
  options,
  catalogContext,
  selectedIds,
  onToggle,
  search,
  onSearch,
  emptyMessage,
}: {
  title: string
  help: string
  options: AssociationOption[]
  catalogContext?: Catalog
  selectedIds: string[]
  onToggle: (id: string) => void
  search: string
  onSearch: (value: string) => void
  emptyMessage: string
}) {
  const query = search.trim().toLowerCase()
  const visible = options.filter((option) =>
    `${option.label} ${option.detail}`.toLowerCase().includes(query)
  )

  return (
    <section className="acs-association-section">
      <div className="acs-subsection-heading">
        <div>
          <span className="acs-section-kicker">CONTENT LINKS</span>
          <h3>{title}</h3>
        </div>
        <span className="acs-association-count">{selectedIds.length} seleccionados</span>
      </div>
      <p className="acs-association-help">{help}</p>
      <input
        className="acs-association-search"
        type="search"
        value={search}
        onChange={(event) => onSearch(event.target.value)}
        placeholder={`Buscar ${title.toLowerCase()}…`}
      />
      <div className="acs-association-list">
        {visible.map((option) => (
          <label className="acs-association-option" key={option.id}>
            <input type="checkbox" checked={selectedIds.includes(option.id)} onChange={() => onToggle(option.id)} />
            {option.module ? (
              <CatalogModuleIcon module={option.module} alt={option.label} size={28} catalogContext={catalogContext} />
            ) : option.icon ? (
              <ModuleIcon icon={option.icon} alt={option.label} size={28} />
            ) : null}
            <span className="acs-association-option-copy">
              <strong>{option.label}</strong>
              <small>{option.detail}</small>
            </span>
          </label>
        ))}
        {visible.length === 0 && <p className="acs-association-empty">{emptyMessage}</p>}
      </div>
    </section>
  )
}
