import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { db } from "../../../db/Dexie"
import { useCharacterStore } from "../../../manager/CharacterStore"
import { useSession } from "../../../db/useSession"
import { useSkillStore } from "../../../db/store/SkillStore"
import { useModuleStore } from "../../../db/store/ModuleStore"
import { usePerkStore } from "../../../db/store/PerkStore"
import { useSkillRestrictionStore } from "../../../db/store/SkillRestrictionStore"
import { useCatalogStore } from "../../../db/store/CatalogStore"
import { fetchModulesByIds } from "../../../services/ModuleService"
import { resolveModuleVariant } from "../../../services/moduleVariants"
import { fetchPerksByIds } from "../../../services/PerkService"
import { fetchItemsByIds } from "../../../services/ItemService"
import { saveSkill } from "../../../services/SkillService"
import { getCreatorIdentity } from "../../../services/CreatorService"
import { calculateCatalogItemPrice } from "../../../services/catalogPricing"
import {
  calculateCatalogLevelsUsed,
  fetchCharacterConstellationProgress,
  purchaseCharacterModule,
  purchaseCharacterPerk,
} from "../../../services/CharacterLaboratoryService"
import { loadCharacterPerkModules, getCharacterSkillSPMultiplier } from "../../../services/CharacterSelfCoreService"
import { buildCharacterSkillView, buildPerkGrantedSkills, type PerkGrantedSkill } from "../../../manager/characterSkillUtils"
import { runSync } from "../../../db/sync/SyncManager"
import { clearDraftById, clearDraftForOrigin, listDraftsOfType, resolveDraftUserId, saveDraft } from "../../../services/DraftService"
import type {
  CharacterPerkModule,
  CharacterSkill,
  Item,
  Module,
  Perk,
  SkillWithModules,
  SkillRestrictionDef,
  DraftRecord,
} from "../../../types/Types"
import CharacterSkillEditorModal, { type CharacterSkillSavePayload } from "./CharacterSkillEditorModal"
import CharacterSkillTemplateModal from "./CharacterSkillTemplateModal"
import SkillDetailView from "../Catalog/skills/SkillDetailView"
import CharacterValueStrip from "./CharacterValueStrip"
import "../../styles/CharacterSkills.scss"
import "../../styles/CharacterSkillsCollapse.scss"
import "../../styles/CharacterSkillDrafts.scss"
import "../../styles/CharacterManagerCompactOverrides.scss"

const EMPTY_SKILLS: SkillWithModules[] = []
const NO_PRICING_MODIFIERS: import("../../../services/catalogPricing").CatalogPricingModifier[] = []

type CharacterSkillDraftPayload = CharacterSkillSavePayload
interface EditTarget {
  characterSkill: CharacterSkill | null
  skill: SkillWithModules | null
  draftPayload?: CharacterSkillDraftPayload | null
}

export interface CharacterSkillTemplateRequirements {
  missingModules: { module: Module; cost: number | null; catalogName: string }[]
  missingRestrictions: { restrictionId: string; name: string; perk: Perk | null; levelCost: number; catalogName: string }[]
  totalCGCost: number
  skillSPCost: number
  canAcquire: boolean
  blockingReasons: string[]
}

interface ModulePurchase { module: Module; catalogId: string; cost: number }
interface RestrictionPurchase { perk: Perk; catalogId: string; coreId: string; levelCost: number }
interface SkillSpReconciliation {
  corrections: { characterSkillId: string; expectedCost: number }[]
  spAdjustment: number
  updatedSkillIds: Set<string>
  balanceUpdated: boolean
  running: boolean
  completed: boolean
  retryCount: number
}

type CharacterSkillListEntry =
  | { kind: "skill"; key: string; sortOrder: number; characterSkill: CharacterSkill; skill: SkillWithModules }
  | { kind: "draft"; key: string; sortOrder: number; record: DraftRecord; characterSkill: CharacterSkill | null; skill: SkillWithModules }
  | { kind: "perk"; key: string; sortOrder: number; perkId: string; skill: SkillWithModules }
  | { kind: "item"; key: string; sortOrder: number; inventoryId: string; skill: SkillWithModules }

function mergeById<T extends { id: string }>(...lists: T[][]): T[] {
  return [...new Map(lists.flat().map((item) => [item.id, item])).values()]
}

function toRestrictionDef(perk: Perk): SkillRestrictionDef {
  return {
    id: perk.id, created_by: perk.created_by, creator_tag: perk.creator_tag,
    name: perk.name, description: perk.description,
    slots_bonus: perk.slots_bonus ?? 0, ep_cost: 0, no_passive: false,
  }
}

function calculateSkillSPCost(skill: SkillWithModules, restrictions: SkillRestrictionDef[]): number {
  const moduleTierCost = skill.modules.reduce((sum, slot) => sum + (slot?.module?.tier ?? 0), 0)
  return moduleTierCost * getCharacterSkillSPMultiplier(skill.restriction_ids ?? [], restrictions)
}

function getModulePurchaseCatalogs(module: Module, catalogs: import("../../../types/Types").Catalog[]): import("../../../types/Types").Catalog[] {
  const directVariantCatalog = module.source_catalog_id
    ? catalogs.filter((catalog) => catalog.id === module.source_catalog_id && (catalog.modules ?? []).includes(module.id))
    : []
  return directVariantCatalog.length > 0 ? directVariantCatalog : catalogs.filter((catalog) => (catalog.modules ?? []).includes(module.id))
}

function getCharacterSkillDraftOrigin(characterId: string, characterSkillId: string | null): string {
  return `${characterId}::${characterSkillId ?? "new"}`
}

function draftToSkill(payload: CharacterSkillDraftPayload, ownerId: string, modulesById: Record<string, Module>): SkillWithModules {
  const slots = payload.moduleIds.map((moduleId, index) => {
    if (!moduleId) return null
    const base = modulesById[moduleId]
    if (!base) return null
    const catalogId = payload.moduleCatalogIds?.[index] ?? null
    const module = resolveModuleVariant(base, catalogId)
    return {
      id: `character-skill-draft-${payload.skillId}-${index}`,
      skill_id: payload.skillId,
      module_id: moduleId,
      position: index,
      sp_cost: module.tier,
      catalog_id: catalogId,
      module,
    }
  })
  return {
    id: payload.skillId,
    created_by: ownerId,
    name: payload.name || "Untitled skill draft",
    description: payload.description,
    contentType: "skill",
    source: "core",
    stat_a: payload.statA,
    stat_b: payload.statB,
    slots: payload.slots,
    spCost: payload.spCost,
    epCost: payload.epCost,
    modules: slots as any,
    restriction_ids: payload.restrictionIds,
    status: payload.publish ? "active" : "hidden",
    isDraft: true,
  }
}

export default function CharacterSkills() {
  const { session } = useSession()
  const data = useCharacterStore((state) => state.data)
  const loadCharacter = useCharacterStore((state) => state.loadCharacter)
  const addSkill = useCharacterStore((state) => state.addSkill)
  const removeSkill = useCharacterStore((state) => state.removeSkill)
  const updateSkill = useCharacterStore((state) => state.updateSkill)
  const reorderSkillList = useCharacterStore((state) => state.reorderSkillList)
  const addSkillModule = useCharacterStore((state) => state.addSkillModule)
  const removeSkillModule = useCharacterStore((state) => state.removeSkillModule)
  const addSkillRestriction = useCharacterStore((state) => state.addSkillRestriction)
  const removeSkillRestriction = useCharacterStore((state) => state.removeSkillRestriction)
  const updateSecondaryStats = useCharacterStore((state) => state.updateSecondaryStats)

  const catalogSkills = useSkillStore((state) => state.catalogSkills)
  const userSkills = useSkillStore((state) => state.userSkillsByUser[data?.character.user_id ?? data?.character.created_by ?? ""] ?? EMPTY_SKILLS)
  const loadCatalogSkills = useSkillStore((state) => state.loadCatalogSkills)
  const loadUserSkills = useSkillStore((state) => state.loadUserSkills)
  const catalogModules = useModuleStore((state) => state.modules)
  const loadModules = useModuleStore((state) => state.load)
  const catalogPerks = usePerkStore((state) => state.perks)
  const catalogPerkById = usePerkStore((state) => state.byId)
  const loadPerks = usePerkStore((state) => state.load)
  const skillRestrictionDefs = useSkillRestrictionStore((state) => state.defs)
  const skillRestrictionsLoaded = useSkillRestrictionStore((state) => state.loaded)
  const loadSkillRestrictionDefs = useSkillRestrictionStore((state) => state.load)
  const catalogs = useCatalogStore((state) => state.catalogs)
  const astralCores = useCatalogStore((state) => state.astralCores)
  const loadCatalogs = useCatalogStore((state) => state.loadCatalogs)

  const [extraModules, setExtraModules] = useState<Module[]>([])
  const [extraPerks, setExtraPerks] = useState<Perk[]>([])
  const [ownedDefinitionsLoading, setOwnedDefinitionsLoading] = useState(false)
  const [perkModuleRows, setPerkModuleRows] = useState<CharacterPerkModule[]>([])
  const [equippedItemDefinitions, setEquippedItemDefinitions] = useState<Item[]>([])
  const [equippedItemsLoading, setEquippedItemsLoading] = useState(false)
  const [progressRows, setProgressRows] = useState<Awaited<ReturnType<typeof fetchCharacterConstellationProgress>>>([])
  const [referencesLoading, setReferencesLoading] = useState(true)
  const [editTarget, setEditTarget] = useState<EditTarget | null>(null)
  const [templatePickerOpen, setTemplatePickerOpen] = useState(false)
  const [draggingSkillIndex, setDraggingSkillIndex] = useState<number | null>(null)
  const [spReconciliationRetry, setSpReconciliationRetry] = useState(0)
  const [characterSkillDrafts, setCharacterSkillDrafts] = useState<DraftRecord[]>([])
  const [draftActionError, setDraftActionError] = useState<string | null>(null)
  const spReconciliationRef = useRef<Map<string, SkillSpReconciliation>>(new Map())

  const character = data?.character
  const characterId = character?.id ?? null
  const ownerId = character?.user_id ?? character?.created_by ?? null
  const draftUserId = resolveDraftUserId(session)
  const creatorIdentity = useMemo(() => getCreatorIdentity(session, false), [session])
  const creatorTag = creatorIdentity.creator_tag ?? null
  const catalogModuleIds = useMemo(() => new Set(catalogModules.map((module) => module.id)), [catalogModules])
  const catalogPerkIds = useMemo(() => new Set(catalogPerks.map((perk) => perk.id)), [catalogPerks])
  const ownedModuleIdsKey = [...new Set([
    ...(data?.modules ?? []).map((entry) => entry.module_id),
    ...perkModuleRows.map((entry) => entry.module_id),
  ])].filter((id) => !catalogModuleIds.has(id)).sort().join("|")
  const ownedPerkIdsKey = [...new Set((data?.perks ?? []).map((entry) => entry.perk_id))].filter((id) => !catalogPerkIds.has(id)).sort().join("|")
  const referencedRestrictionIdsKey = [...new Set([...catalogSkills, ...userSkills].flatMap((skill) => skill.restriction_ids ?? []))].sort().join("|")
  const extraPerkIdsKey = [...new Set([
    ...(ownedPerkIdsKey ? ownedPerkIdsKey.split("|") : []),
    ...(referencedRestrictionIdsKey ? referencedRestrictionIdsKey.split("|") : []),
  ])].filter((id) => !catalogPerkIds.has(id)).sort().join("|")
  const ownedCharacterPerkRowIds = useMemo(() => new Set((data?.perks ?? []).map((entry) => entry.id)), [data?.perks])
  const equippedItemIdsKey = useMemo(() => [...new Set(
    (data?.items ?? []).filter((entry) => entry.equipped && entry.quantity > 0).map((entry) => entry.item_id),
  )].sort().join("|"), [data?.items])

  useEffect(() => {
    let cancelled = false
    setReferencesLoading(true)
    void Promise.all([loadCatalogSkills(), ownerId ? loadUserSkills(ownerId) : Promise.resolve(), loadModules(), loadPerks(), loadCatalogs(), loadSkillRestrictionDefs()]).finally(() => {
      if (!cancelled) setReferencesLoading(false)
    })
    return () => { cancelled = true }
  }, [ownerId, loadCatalogSkills, loadUserSkills, loadModules, loadPerks, loadCatalogs, loadSkillRestrictionDefs])

  useEffect(() => {
    let cancelled = false
    setOwnedDefinitionsLoading(true)
    void Promise.all([
      ownedModuleIdsKey ? fetchModulesByIds(ownedModuleIdsKey.split("|")) : Promise.resolve([]),
      extraPerkIdsKey ? fetchPerksByIds(extraPerkIdsKey.split("|")) : Promise.resolve([]),
    ]).then(([modules, perks]) => {
      if (cancelled) return
      setExtraModules(modules)
      setExtraPerks(perks)
    }).catch((fetchError) => console.warn("Could not resolve all owned character skill definitions", fetchError)).finally(() => {
      if (!cancelled) setOwnedDefinitionsLoading(false)
    })
    return () => { cancelled = true }
  }, [ownedModuleIdsKey, extraPerkIdsKey])

  useEffect(() => {
    if (!characterId) { setPerkModuleRows([]); setProgressRows([]); return }
    let cancelled = false
    void Promise.all([loadCharacterPerkModules(characterId, ownedCharacterPerkRowIds), fetchCharacterConstellationProgress(characterId)]).then(([moduleRows, progress]) => {
      if (cancelled) return
      setPerkModuleRows(moduleRows)
      setProgressRows(progress)
    }).catch((loadError) => console.error("Could not load character skill progression", loadError))
    return () => { cancelled = true }
  }, [characterId, ownedCharacterPerkRowIds])

  useEffect(() => {
    if (!equippedItemIdsKey) {
      setEquippedItemDefinitions([])
      setEquippedItemsLoading(false)
      return
    }
    let cancelled = false
    setEquippedItemsLoading(true)
    void fetchItemsByIds(equippedItemIdsKey.split("|")).then((loaded) => {
      if (!cancelled) setEquippedItemDefinitions(loaded)
    }).catch((loadError) => {
      console.error("Could not load active skills from equipped items", loadError)
      if (!cancelled) setEquippedItemDefinitions([])
    }).finally(() => {
      if (!cancelled) setEquippedItemsLoading(false)
    })
    return () => { cancelled = true }
  }, [equippedItemIdsKey])

  useEffect(() => {
    let cancelled = false
    if (!characterId) { setCharacterSkillDrafts([]); return }
    void listDraftsOfType("character_skill", draftUserId).then((drafts) => {
      if (!cancelled) setCharacterSkillDrafts(drafts.filter((draft) => String(draft.published_id ?? "").startsWith(`${characterId}::`)))
    }).catch((error) => console.warn("Could not load character skill drafts", error))
    return () => { cancelled = true }
  }, [characterId, draftUserId])

  const modulesById = useMemo(() => Object.fromEntries(mergeById(catalogModules, extraModules).map((module) => [module.id, module])), [catalogModules, extraModules])
  const perks = useMemo(() => mergeById(catalogPerks, extraPerks), [catalogPerks, extraPerks])
  const perksById = useMemo(() => ({ ...catalogPerkById, ...Object.fromEntries(perks.map((perk) => [perk.id, perk])) }), [catalogPerkById, perks])
  const allSkills = useMemo(() => mergeById(catalogSkills, userSkills), [catalogSkills, userSkills])
  const skillsById = useMemo(() => new Map(allSkills.map((skill) => [skill.id, skill])), [allSkills])
  const ownedModules = useMemo(() => {
    const ids = new Set((data?.modules ?? []).map((entry) => entry.module_id))
    return [...ids].map((id) => modulesById[id]).filter((module): module is Module => Boolean(module)).sort((a, b) => a.tier - b.tier || a.name.localeCompare(b.name))
  }, [data?.modules, modulesById])
  const allModules = useMemo(() => mergeById(catalogModules, extraModules).sort((a, b) => a.tier - b.tier || a.name.localeCompare(b.name)), [catalogModules, extraModules])

  const ownedRestrictionPerks = useMemo(() => {
    const ids = new Set((data?.perks ?? []).map((entry) => entry.perk_id))
    return perks.filter((perk) => ids.has(perk.id) && perk.perk_type === "Restricción")
  }, [data?.perks, perks])
  const baseRestrictionDefinitions = useMemo(() => skillRestrictionDefs.filter((definition) => !perksById[definition.id]), [skillRestrictionDefs, perksById])
  const ownedRestrictions = useMemo(() => mergeById(baseRestrictionDefinitions, ownedRestrictionPerks.map(toRestrictionDef)), [baseRestrictionDefinitions, ownedRestrictionPerks])
  const availableSP = Number(data?.secondaryStats.sp ?? 0)

  const characterSkillViews = useMemo(() => {
    if (!data) return []
    return [...data.skills].sort((a, b) => (a.sort_order ?? Number.MAX_SAFE_INTEGER) - (b.sort_order ?? Number.MAX_SAFE_INTEGER) || a.created_at.localeCompare(b.created_at)).flatMap((characterSkill) => {
      const definition = skillsById.get(characterSkill.base_skill_id)
      if (!definition) return []
      return [{ characterSkill, skill: buildCharacterSkillView({ characterSkillId: characterSkill.id, definition, data, modulesById }) }]
    })
  }, [data, skillsById, modulesById])

  const restrictionDefinitions = useMemo(() => mergeById(skillRestrictionDefs, perks.filter((perk) => perk.perk_type === "Restricción").map(toRestrictionDef)), [skillRestrictionDefs, perks])
  const perkGrantedSkills: PerkGrantedSkill[] = useMemo(() => data ? buildPerkGrantedSkills({ data, perks, perkModuleRows, modulesById, restrictionDefinitions }) : [], [data, perks, perkModuleRows, modulesById, restrictionDefinitions])
  const orderedSkills = useMemo(() => characterSkillViews.map(({ characterSkill, skill }) => ({ characterSkill, skill: { ...skill, spCost: calculateSkillSPCost(skill, restrictionDefinitions) } })), [characterSkillViews, restrictionDefinitions])
  const equippedItemSkillEntries = useMemo(() => {
    if (!data) return []
    const itemById = new Map(equippedItemDefinitions.map((item) => [item.id, item]))
    const entries: { kind: "item"; key: string; sortOrder: number; inventoryId: string; skill: SkillWithModules }[] = []
    for (const row of data.items) {
      if (!row.equipped || row.quantity <= 0) continue
      const item = itemById.get(row.item_id)
      if (!item || item.item_type === "component") continue
      const itemTitle = row.name_override?.trim() || item.name
      for (const skill of item.skills ?? []) {
        entries.push({
          kind: "item",
          key: `item:${row.id}:${skill.id}`,
          sortOrder: 0,
          inventoryId: row.id,
          skill: { ...skill, name: `${itemTitle} - ${skill.name}` },
        })
      }
    }
    return entries
  }, [data, equippedItemDefinitions])
  const skillListEntries = useMemo<CharacterSkillListEntry[]>(() => {
    if (!characterId) return []

    const draftByOrigin = new Map(characterSkillDrafts.map((record) => [record.published_id, record]))
    const savedEntries: CharacterSkillListEntry[] = orderedSkills
      .filter(({ characterSkill }) => !draftByOrigin.has(getCharacterSkillDraftOrigin(characterId, characterSkill.id)))
      .map(({ characterSkill, skill }, index) => ({
        kind: "skill",
        key: `skill:${characterSkill.id}`,
        sortOrder: characterSkill.sort_order ?? index,
        characterSkill,
        skill,
      }))

    const highestSavedOrder = Math.max(-1, ...orderedSkills.map(({ characterSkill }, index) => characterSkill.sort_order ?? index))
    const draftEntries: CharacterSkillListEntry[] = characterSkillDrafts.map((record, index) => {
      const origin = String(record.published_id ?? "")
      const prefix = `${characterId}::`
      const suffix = origin.startsWith(prefix) ? origin.slice(prefix.length) : "new"
      const characterSkill = suffix !== "new" ? data?.skills.find((entry) => entry.id === suffix) ?? null : null
      return {
        kind: "draft",
        key: `draft:${record.id}`,
        sortOrder: record.sort_order ?? characterSkill?.sort_order ?? highestSavedOrder + index + 1,
        record,
        characterSkill,
        skill: draftToSkill(record.payload as CharacterSkillDraftPayload, ownerId ?? "draft", modulesById),
      }
    })

    const regularAndDraftEntries = [...savedEntries, ...draftEntries]
      .sort((a, b) => a.sortOrder - b.sortOrder || a.key.localeCompare(b.key))
    const perkEntries: CharacterSkillListEntry[] = perkGrantedSkills.map(({ perkId, skill }) => ({
      kind: "perk",
      key: `perk:${perkId}`,
      sortOrder: 0,
      perkId,
      skill,
    }))
    const itemEntries: CharacterSkillListEntry[] = equippedItemSkillEntries
    const fallbackEntries = [...regularAndDraftEntries, ...perkEntries, ...itemEntries]
    const persistedOrder = data?.character.skill_order ?? []
    const persistedPositions = new Map<string, number>(persistedOrder.map((key, index) => [key, index] as const))

    return fallbackEntries
      .map((entry, index) => ({
        ...entry,
        sortOrder: persistedPositions.get(entry.key) ?? persistedOrder.length + index,
      }))
      .sort((a, b) => a.sortOrder - b.sortOrder || a.key.localeCompare(b.key))
  }, [characterId, characterSkillDrafts, orderedSkills, data?.skills, data?.character.skill_order, ownerId, modulesById, perkGrantedSkills, equippedItemSkillEntries])

  const getTemplateRequirements = useCallback((skill: SkillWithModules): CharacterSkillTemplateRequirements => {
    const blockingReasons: string[] = []
    const ownedIds = new Set((data?.modules ?? []).map((entry) => entry.module_id))
    const ownedRestrictionIds = new Set(ownedRestrictions.map((restriction) => restriction.id))
    const modulePurchases: ModulePurchase[] = []
    const missingModules: CharacterSkillTemplateRequirements["missingModules"] = []
    const uniqueModules = [...new Map(skill.modules.filter((slot) => Boolean(slot?.module)).map((slot) => [slot!.module_id, slot!.module])).values()]

    for (const module of uniqueModules) {
      if (ownedIds.has(module.id)) continue
      const choices = getModulePurchaseCatalogs(module, catalogs).map((catalog) => ({
        catalog,
        cost: calculateCatalogItemPrice({ tier: module.tier, catalogId: catalog.id, catalogs, category: "module", modifiers: NO_PRICING_MODIFIERS }),
      })).filter((choice) => choice.cost !== null).sort((a, b) => (a.cost ?? Number.MAX_SAFE_INTEGER) - (b.cost ?? Number.MAX_SAFE_INTEGER))
      const choice = choices[0]
      if (!choice || choice.cost === null) {
        missingModules.push({ module, cost: null, catalogName: "No purchase source" })
        blockingReasons.push(`${module.name} is not assigned to a purchasable constellation.`)
      } else {
        modulePurchases.push({ module, catalogId: choice.catalog.id, cost: choice.cost })
        missingModules.push({ module, cost: choice.cost, catalogName: choice.catalog.name })
      }
    }

    const restrictionPurchases: RestrictionPurchase[] = []
    const missingRestrictions: CharacterSkillTemplateRequirements["missingRestrictions"] = []
    for (const restrictionId of [...new Set(skill.restriction_ids ?? [])]) {
      if (ownedRestrictionIds.has(restrictionId)) continue
      const perk = perksById[restrictionId]
      if (!perk || perk.perk_type !== "Restricción" || !perk.astral_core_id) {
        const restrictionName = perk?.name ?? `Unknown restriction (${restrictionId})`
        missingRestrictions.push({ restrictionId, name: restrictionName, perk: null, levelCost: 0, catalogName: "Unavailable" })
        blockingReasons.push(`Restriction ${restrictionName} is not an acquirable Self Core restriction perk.`)
        continue
      }
      const core = astralCores.find((entry) => entry.id === perk.astral_core_id)
      const catalog = core?.catalog_id ? catalogs.find((entry) => entry.id === core.catalog_id) : undefined
      if (!core || !catalog) {
        missingRestrictions.push({ restrictionId, name: perk.name, perk: null, levelCost: 0, catalogName: "Unavailable" })
        blockingReasons.push(`The constellation for ${perk.name} could not be found.`)
        continue
      }
      const levelCost = Math.max(0, Number(perk.tier) || 0)
      restrictionPurchases.push({ perk, catalogId: catalog.id, coreId: core.id, levelCost })
      missingRestrictions.push({ restrictionId, name: perk.name, perk, levelCost, catalogName: catalog.name })
    }

    const totalCGCost = modulePurchases.reduce((sum, purchase) => sum + purchase.cost, 0)
    if (totalCGCost > Number(data?.secondaryStats.cg ?? 0)) blockingReasons.push(`Not enough CG. The missing modules cost ${totalCGCost} CG.`)
    const skillSPCost = calculateSkillSPCost(skill, restrictionDefinitions)
    if (skillSPCost > Number(data?.secondaryStats.sp ?? 0)) blockingReasons.push(`Not enough SP. Copying this skill costs ${skillSPCost} SP.`)

    const projectedCgByCatalog = new Map<string, number>()
    for (const purchase of modulePurchases) projectedCgByCatalog.set(purchase.catalogId, (projectedCgByCatalog.get(purchase.catalogId) ?? 0) + purchase.cost)
    const restrictionsByCatalog = new Map<string, RestrictionPurchase[]>()
    for (const purchase of restrictionPurchases) {
      const group = restrictionsByCatalog.get(purchase.catalogId) ?? []
      group.push(purchase)
      restrictionsByCatalog.set(purchase.catalogId, group)
    }
    for (const [catalogId, purchases] of restrictionsByCatalog) {
      const catalog = catalogs.find((entry) => entry.id === catalogId)
      if (!catalog || !characterId) continue
      const currentProgress = progressRows.find((entry) => entry.catalog_id === catalogId)?.cg_invested ?? 0
      const projectedLevels = Math.floor((currentProgress + (projectedCgByCatalog.get(catalogId) ?? 0)) / 3)
      const levelsUsed = calculateCatalogLevelsUsed({ catalogId, characterPerks: data?.perks ?? [], perks, cores: astralCores, statModifiers: data?.statModifiers ?? [], statTree: catalog.stat_tree })
      const levelsNeeded = purchases.reduce((sum, purchase) => sum + purchase.levelCost, 0)
      if (levelsUsed + levelsNeeded > projectedLevels) blockingReasons.push(`${catalog.name} needs ${levelsNeeded} more perk level(s); ${Math.max(0, projectedLevels - levelsUsed)} are available after the module purchases.`)
    }
    return { missingModules, missingRestrictions, totalCGCost, skillSPCost, canAcquire: blockingReasons.length === 0, blockingReasons: [...new Set(blockingReasons)] }
  }, [data, ownedRestrictions, catalogs, perks, perksById, astralCores, progressRows, characterId, restrictionDefinitions])

  const findTemplatePurchases = useCallback((skill: SkillWithModules) => {
    const requirements = getTemplateRequirements(skill)
    const ownedIds = new Set((data?.modules ?? []).map((entry) => entry.module_id))
    const ownedRestrictionIds = new Set(ownedRestrictions.map((restriction) => restriction.id))
    const modulePurchases: ModulePurchase[] = []
    const restrictionPurchases: RestrictionPurchase[] = []
    const uniqueModules = [...new Map(skill.modules.filter((slot) => Boolean(slot?.module)).map((slot) => [slot!.module_id, slot!.module])).values()]
    for (const module of uniqueModules) {
      if (ownedIds.has(module.id)) continue
      const choice = getModulePurchaseCatalogs(module, catalogs).map((catalog) => ({
        catalog,
        cost: calculateCatalogItemPrice({ tier: module.tier, catalogId: catalog.id, catalogs, category: "module", modifiers: NO_PRICING_MODIFIERS }),
      })).filter((entry) => entry.cost !== null).sort((a, b) => (a.cost ?? Infinity) - (b.cost ?? Infinity))
      if (choice[0]?.cost !== null && choice[0]?.cost !== undefined) modulePurchases.push({ module, catalogId: choice[0].catalog.id, cost: choice[0].cost })
    }
    for (const id of [...new Set(skill.restriction_ids ?? [])]) {
      if (ownedRestrictionIds.has(id)) continue
      const perk = perksById[id]
      if (!perk || perk.perk_type !== "Restricción" || !perk.astral_core_id) continue
      const core = astralCores.find((entry) => entry.id === perk.astral_core_id)
      if (!core?.catalog_id) continue
      restrictionPurchases.push({ perk, coreId: core.id, catalogId: core.catalog_id, levelCost: Math.max(0, Number(perk.tier) || 0) })
    }
    if (!requirements.canAcquire) throw new Error(requirements.blockingReasons.join(" "))
    return { modulePurchases, restrictionPurchases }
  }, [getTemplateRequirements, data?.modules, ownedRestrictions, catalogs, perksById, astralCores])

  const syncAfterChange = useCallback(() => {
    if (!ownerId) return
    void runSync(ownerId).catch((syncError) => console.warn("Character skill changes are saved locally and will sync later", syncError))
  }, [ownerId])

  // Existing SP corrections are reconciled once, without charging again on retries.
  useEffect(() => {
    if (!data || !characterId || referencesLoading || ownedDefinitionsLoading || !skillRestrictionsLoaded) return
    const ids = new Set(orderedSkills.map(({ characterSkill }) => characterSkill.id))
    const hasUnresolvedModule = data.skillModules.some((link) => ids.has(link.character_skill_id) && !modulesById[link.module_id])
    const hasUnresolvedRestriction = orderedSkills.some(({ skill }) => (skill.restriction_ids ?? []).some((id) => !restrictionDefinitions.some((restriction) => restriction.id === id)))
    if (hasUnresolvedModule || hasUnresolvedRestriction) return

    let pending = spReconciliationRef.current.get(characterId)
    if (!pending) {
      const corrections = orderedSkills.flatMap(({ characterSkill, skill }) => {
        if (characterSkill.sp_cost == null) return []
        const storedCost = Number(characterSkill.sp_cost)
        const expectedCost = calculateSkillSPCost(skill, restrictionDefinitions)
        return storedCost === expectedCost ? [] : [{ characterSkillId: characterSkill.id, expectedCost, storedCost }]
      })
      pending = {
        corrections: corrections.map(({ characterSkillId, expectedCost }) => ({ characterSkillId, expectedCost })),
        spAdjustment: corrections.reduce((sum, correction) => sum + correction.storedCost - correction.expectedCost, 0),
        updatedSkillIds: new Set<string>(), balanceUpdated: false, running: false, completed: corrections.length === 0, retryCount: 0,
      }
      spReconciliationRef.current.set(characterId, pending)
    }
    if (pending.completed || pending.running) return
    pending.running = true
    void (async () => {
      try {
        for (const correction of pending!.corrections) {
          if (pending!.updatedSkillIds.has(correction.characterSkillId)) continue
          if (useCharacterStore.getState().data?.character.id !== characterId) { pending!.running = false; return }
          await updateSkill(correction.characterSkillId, { sp_cost: correction.expectedCost })
          pending!.updatedSkillIds.add(correction.characterSkillId)
        }
        if (!pending!.balanceUpdated && pending!.spAdjustment !== 0) {
          const currentData = useCharacterStore.getState().data
          if (currentData?.character.id !== characterId) { pending!.running = false; return }
          await updateSecondaryStats({ sp: Number(currentData.secondaryStats.sp ?? 0) + pending!.spAdjustment })
          pending!.balanceUpdated = true
          syncAfterChange()
        }
        pending!.completed = true
      } catch (reconciliationError) {
        pending!.running = false
        console.error("Could not reconcile existing character skill SP costs", reconciliationError)
        if (pending!.retryCount < 1) { pending!.retryCount += 1; setSpReconciliationRetry((value) => value + 1) }
        return
      } finally { if (pending) pending.running = false }
    })()
  }, [data, characterId, referencesLoading, ownedDefinitionsLoading, skillRestrictionsLoaded, orderedSkills, modulesById, restrictionDefinitions, updateSkill, updateSecondaryStats, syncAfterChange, spReconciliationRetry])

  const refreshCharacterDrafts = useCallback(async () => {
    const drafts = await listDraftsOfType("character_skill", draftUserId)
    setCharacterSkillDrafts(drafts.filter((draft) => characterId && String(draft.published_id ?? "").startsWith(`${characterId}::`)))
  }, [draftUserId, characterId])

  const handleAutoDraftSave = useCallback(async (payload: CharacterSkillDraftPayload, characterSkillId: string | null) => {
    if (!characterId) return
    const origin = getCharacterSkillDraftOrigin(characterId, characterSkillId)
    const existingRecord = characterSkillDrafts.find((record) => record.published_id === origin)
    const linkedSkill = characterSkillId ? data?.skills.find((entry) => entry.id === characterSkillId) : null
    const nextOrder = existingRecord?.sort_order ?? linkedSkill?.sort_order ?? Math.max(-1, ...skillListEntries.map((entry) => entry.sortOrder)) + 1
    const draftId = await saveDraft("character_skill", draftUserId, origin, payload)
    await db.drafts.update(draftId, { sort_order: nextOrder })
    await refreshCharacterDrafts()
  }, [characterId, characterSkillDrafts, data?.skills, draftUserId, skillListEntries, refreshCharacterDrafts])

  const handleClearDraft = useCallback(async (characterSkillId: string | null) => {
    if (!characterId) return
    await clearDraftForOrigin("character_skill", draftUserId, getCharacterSkillDraftOrigin(characterId, characterSkillId))
    await refreshCharacterDrafts()
  }, [characterId, draftUserId, refreshCharacterDrafts])

  const handleDiscardDraft = useCallback(async (draftId: string) => {
    if (!window.confirm("Discard this unsaved skill draft? This cannot be undone.")) return
    try {
      setDraftActionError(null)
      await clearDraftById(draftId)
      await refreshCharacterDrafts()
    } catch (discardError) {
      console.error("Could not discard character skill draft", discardError)
      setDraftActionError("Could not discard this draft. Please try again.")
    }
  }, [refreshCharacterDrafts])

  const handleUseTemplate = (skill: SkillWithModules) => {
    setTemplatePickerOpen(false)
    setEditTarget({ characterSkill: null, skill, draftPayload: null })
  }

  const handleAcquireAndUseTemplate = async (skill: SkillWithModules) => {
    if (!character || !ownerId) throw new Error("Select a character before copying a skill.")
    const plan = findTemplatePurchases(skill)
    for (const purchase of plan.modulePurchases) await purchaseCharacterModule({ characterId: character.id, moduleId: purchase.module.id, catalogId: purchase.catalogId, modifiers: NO_PRICING_MODIFIERS })
    for (const purchase of plan.restrictionPurchases) await purchaseCharacterPerk({ characterId: character.id, perkId: purchase.perk.id, coreId: purchase.coreId, catalogId: purchase.catalogId })
    const requiredIds = skill.modules.map((slot) => slot?.module_id).filter((id): id is string => Boolean(id))
    const [fetchedModules, fetchedPerks] = await Promise.all([
      requiredIds.length ? fetchModulesByIds(requiredIds) : Promise.resolve([]),
      plan.restrictionPurchases.length ? fetchPerksByIds(plan.restrictionPurchases.map((purchase) => purchase.perk.id)) : Promise.resolve([]),
    ])
    setExtraModules((current) => mergeById(current, fetchedModules))
    setExtraPerks((current) => mergeById(current, fetchedPerks))
    await loadCharacter(character.id)
    syncAfterChange()
    setTemplatePickerOpen(false)
    setEditTarget({ characterSkill: null, skill, draftPayload: null })
  }

  const handleSave = async (payload: CharacterSkillSavePayload) => {
    if (!data || !characterId || !ownerId) throw new Error("Character data is unavailable.")
    const existingCharacterSkill = editTarget?.characterSkill ?? null
    const oldSPCost = existingCharacterSkill ? Number(existingCharacterSkill.sp_cost ?? (editTarget?.skill ? calculateSkillSPCost(editTarget.skill, restrictionDefinitions) : 0)) : 0
    const nextSP = availableSP - (payload.spCost - oldSPCost)
    if (nextSP < 0) throw new Error(`Not enough SP. ${payload.spCost} SP is required and ${availableSP} SP is available.`)

    const modules = payload.moduleIds.flatMap((moduleId, position) => {
      if (!moduleId) return []
      const base = modulesById[moduleId]
      if (!base || !ownedModules.some((owned) => owned.id === moduleId)) throw new Error("A selected module is no longer in this character's Self Core.")
      const catalogId = payload.moduleCatalogIds?.[position] ?? null
      const module = resolveModuleVariant(base, catalogId)
      return [{ id: crypto.randomUUID(), module_id: moduleId, position, sp_cost: module.tier, catalog_id: catalogId }]
    })
    const missingRestriction = payload.restrictionIds.find((id) => !ownedRestrictions.some((restriction) => restriction.id === id))
    if (missingRestriction) throw new Error("A selected restriction is no longer in this character's Self Core.")

    await saveSkill({
      id: payload.skillId, created_by: ownerId, creator_tag: creatorTag,
      name: payload.name, description: payload.description, source: "core",
      stat_a: payload.statA, stat_b: payload.statB, slots: payload.slots,
      sp_cost: payload.baseSPCost, ep_cost: payload.epCost, modules,
      restrictions: payload.restrictionIds, status: payload.publish ? "active" : "hidden",
    })

    let characterSkillId: string
    if (existingCharacterSkill) {
      characterSkillId = existingCharacterSkill.id
      await updateSkill(existingCharacterSkill.id, { base_skill_id: payload.skillId, sp_cost: payload.spCost, invocation_inherit_stats: payload.invocationInheritStats, invocation_inherit_skills: payload.invocationInheritSkills })
    } else {
      const newSkillDraft = characterSkillDrafts.find((record) => record.published_id === getCharacterSkillDraftOrigin(characterId, null))
      const nextOrder = newSkillDraft?.sort_order ?? Math.max(-1, ...skillListEntries.map((entry) => entry.sortOrder)) + 1
      characterSkillId = await addSkill({ character_id: characterId, base_skill_id: payload.skillId, sort_order: nextOrder, sp_cost: payload.spCost, invocation_inherit_stats: payload.invocationInheritStats, invocation_inherit_skills: payload.invocationInheritSkills })
    }

    const oldModules = data.skillModules.filter((row) => row.character_skill_id === characterSkillId)
    const oldRestrictions = data.skillRestrictions.filter((row) => row.character_skill_id === characterSkillId)
    for (const row of oldModules) await removeSkillModule(row.id)
    for (const row of oldRestrictions) await removeSkillRestriction(row.id)
    for (const entry of modules) await addSkillModule({ character_skill_id: characterSkillId, module_id: entry.module_id, position: entry.position, sp_cost: entry.sp_cost, catalog_id: entry.catalog_id ?? null })
    for (const restrictionId of payload.restrictionIds) await addSkillRestriction({ character_skill_id: characterSkillId, restriction_id: restrictionId })
    await updateSecondaryStats({ sp: nextSP })
    await handleClearDraft(existingCharacterSkill?.id ?? null)
    await loadUserSkills(ownerId, true)
    await loadCharacter(characterId)
    syncAfterChange()
    setEditTarget(null)
  }

  const handleDeleteSkill = async (characterSkill: CharacterSkill, skill: SkillWithModules) => {
    if (!data || !characterId) return
    await removeSkill(characterSkill.id)
    await handleClearDraft(characterSkill.id)
    const refundedSP = Number(characterSkill.sp_cost ?? calculateSkillSPCost(skill, restrictionDefinitions))
    await updateSecondaryStats({ sp: availableSP + refundedSP })
    await loadCharacter(characterId)
    syncAfterChange()
    setEditTarget(null)
  }

  const openNewSkill = () => {
    const origin = getCharacterSkillDraftOrigin(characterId ?? "", null)
    const record = characterSkillDrafts.find((draft) => draft.published_id === origin)
    if (record) {
      const payload = record.payload as CharacterSkillDraftPayload
      const skill = draftToSkill(payload, ownerId ?? "draft", modulesById)
      setEditTarget({ characterSkill: null, skill, draftPayload: payload })
    } else setEditTarget({ characterSkill: null, skill: null, draftPayload: null })
  }

  const openExistingSkill = (characterSkill: CharacterSkill, skill: SkillWithModules) => {
    const origin = getCharacterSkillDraftOrigin(characterId ?? "", characterSkill.id)
    const record = characterSkillDrafts.find((draft) => draft.published_id === origin)
    if (record) {
      const payload = record.payload as CharacterSkillDraftPayload
      setEditTarget({ characterSkill, skill: draftToSkill(payload, ownerId ?? "draft", modulesById), draftPayload: payload })
    } else setEditTarget({ characterSkill, skill, draftPayload: null })
  }

  const openDraftRecord = (record: DraftRecord) => {
    if (!characterId) return
    const payload = record.payload as CharacterSkillDraftPayload
    const prefix = `${characterId}::`
    const suffix = String(record.published_id ?? "").startsWith(prefix) ? String(record.published_id).slice(prefix.length) : "new"
    const characterSkill = suffix === "new" ? null : data?.skills.find((entry) => entry.id === suffix) ?? null
    setEditTarget({ characterSkill, skill: draftToSkill(payload, ownerId ?? "draft", modulesById), draftPayload: payload })
  }

  const moveSkill = async (from: number, to: number) => {
    if (equippedItemsLoading || to < 0 || to >= skillListEntries.length) return
    const next = [...skillListEntries]
    const [moved] = next.splice(from, 1)
    next.splice(to, 0, moved)
    const skillOrders: Array<{ skillId: string; sortOrder: number }> = []
    const draftOrders: Array<{ draftId: string; sortOrder: number }> = []
    next.forEach((entry, index) => {
      if (entry.kind === "skill") skillOrders.push({ skillId: entry.characterSkill.id, sortOrder: index })
      if (entry.kind === "draft") {
        draftOrders.push({ draftId: entry.record.id, sortOrder: index })
        if (entry.characterSkill) skillOrders.push({ skillId: entry.characterSkill.id, sortOrder: index })
      }
    })
    await reorderSkillList(next.map((entry) => entry.key), skillOrders, draftOrders)
    await refreshCharacterDrafts()
    syncAfterChange()
  }

  if (!data) return <p className="character-section-empty">Select a character first.</p>
  const skillTemplateList = catalogSkills.filter((skill) => skill.source === "core")

  return (
    <div className="character-skills-page">
      <div className="character-skills-toolbar character-skills-toolbar--minimal">
        <CharacterValueStrip entries={[{ label: "SP", value: availableSP }]} ariaLabel="Available skill points" />
        <div className="character-skills-toolbar-actions">
          <button type="button" className="character-skill-template-button" onClick={() => setTemplatePickerOpen(true)} disabled={referencesLoading || ownedDefinitionsLoading || !skillRestrictionsLoaded || skillTemplateList.length === 0}>Import skill</button>
          <button type="button" className="character-skill-create-button" onClick={openNewSkill} disabled={referencesLoading || ownedDefinitionsLoading || !skillRestrictionsLoaded}>＋ New skill</button>
        </div>
      </div>

      <section className="character-skills-group">
        <header><span>{skillListEntries.length} skill{skillListEntries.length === 1 ? "" : "s"}</span>{equippedItemsLoading && <span>Loading equipped item skills…</span>}</header>
        {draftActionError && <p className="character-skills-message is-error" role="alert">{draftActionError}</p>}
        {skillListEntries.length === 0 && !equippedItemsLoading ? <div className="character-skills-empty-state"><p>No skills yet.</p></div> : <div className="character-skills-grid">
          {skillListEntries.map((entry, index) => <article
            className={`character-skill-card-wrap${entry.kind === "draft" ? " is-draft" : ""}${entry.kind === "perk" ? " is-perk-skill" : ""}${entry.kind === "item" ? " is-item-skill" : ""}`}
            key={entry.key}
            title="Drag the blank card space to reorder this skill"
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => { event.preventDefault(); const from = Number(event.dataTransfer.getData("text/plain")); if (Number.isInteger(from)) void moveSkill(from, index); setDraggingSkillIndex(null) }}
          >
            <div className="character-skill-card-drag-surface" draggable={!equippedItemsLoading} onDragStart={(event) => {
              event.dataTransfer.setData("text/plain", String(index)); event.dataTransfer.effectAllowed = "move"
              const card = event.currentTarget.closest<HTMLElement>(".character-skill-card-wrap")
              if (card) event.dataTransfer.setDragImage(card, card.offsetWidth / 2, Math.min(28, card.offsetHeight / 2))
              setDraggingSkillIndex(index)
            }} onDragEnd={() => setDraggingSkillIndex(null)} aria-hidden="true" />
            <div className={`character-skill-card-content${draggingSkillIndex === index ? " is-dragging" : ""}`} draggable={false}>
              <SkillDetailView item={entry.skill} restrictionDefinitions={restrictionDefinitions} showTags={false} iconOnlyModuleToggle showRestrictionTitle={true} collapsible />
            </div>
            {entry.kind === "draft" ? <>
              <span className="character-skill-card-origin">Draft</span>
              <div className="character-skill-card-actions">
                <button type="button" onClick={() => openDraftRecord(entry.record)} aria-label={`Edit ${entry.skill.name}`} title="Edit skill"><svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" focusable="false"><path d="M12 20h9" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L8 18l-4 1 1-4Z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg></button>
                <button type="button" className="character-skill-delete-button character-skill-draft-discard" onClick={() => { void handleDiscardDraft(entry.record.id) }} aria-label={`Discard ${entry.skill.name} draft`} title="Discard draft"><svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" focusable="false"><path d="m6 6 12 12M18 6 6 18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"/></svg></button>
              </div>
            </> : entry.kind === "skill" ? <div className="character-skill-card-actions">
              <button type="button" className="character-skill-edit-button" onClick={() => openExistingSkill(entry.characterSkill, entry.skill)} aria-label={`Edit ${entry.skill.name}`} title="Edit skill"><svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" focusable="false"><path d="M12 20h9" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L8 18l-4 1 1-4Z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg></button>
            </div> : <span className="character-skill-card-origin">{entry.kind === "perk" ? "Perk" : "Item"}</span>}
          </article>)}
        </div>}
      </section>

      {editTarget && ownerId && <CharacterSkillEditorModal
        key={`${editTarget.characterSkill?.id ?? "new"}:${editTarget.skill?.id ?? "blank"}`}
        initialData={editTarget.skill}
        draftPayload={editTarget.draftPayload}
        isEditing={Boolean(editTarget.characterSkill)}
        ownerId={ownerId}
        previousSPCost={editTarget.characterSkill ? Number(editTarget.characterSkill.sp_cost ?? (editTarget.skill ? calculateSkillSPCost(editTarget.skill, restrictionDefinitions) : 0)) : 0}
        ownedModules={ownedModules}
        allModules={allModules}
        ownedRestrictions={ownedRestrictions}
        availableSP={availableSP}
        onSave={handleSave}
        onAutoDraftSave={(payload) => handleAutoDraftSave(payload, editTarget.characterSkill?.id ?? null)}
        onDelete={editTarget.characterSkill && editTarget.skill ? () => handleDeleteSkill(editTarget.characterSkill as CharacterSkill, editTarget.skill as SkillWithModules) : undefined}
        onClose={() => setEditTarget(null)}
      />}

      {templatePickerOpen && <CharacterSkillTemplateModal skills={skillTemplateList} restrictionDefinitions={restrictionDefinitions} getRequirements={getTemplateRequirements} onUse={handleUseTemplate} onAcquireAndUse={handleAcquireAndUseTemplate} onClose={() => setTemplatePickerOpen(false)} />}
    </div>
  )
}
