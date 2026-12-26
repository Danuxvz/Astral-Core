import { useCallback, useEffect, useMemo, useState } from "react"
import { useCharacterStore } from "../../../manager/CharacterStore"
import { useSession } from "../../../db/useSession"
import { useSkillStore } from "../../../db/store/SkillStore"
import { useModuleStore } from "../../../db/store/ModuleStore"
import { usePerkStore } from "../../../db/store/PerkStore"
import { useSkillRestrictionStore } from "../../../db/store/SkillRestrictionStore"
import { useCatalogStore } from "../../../db/store/CatalogStore"
import { fetchModulesByIds } from "../../../services/ModuleService"
import { fetchPerksByIds } from "../../../services/PerkService"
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
import type {
  CharacterPerkModule,
  CharacterSkill,
  Module,
  Perk,
  SkillWithModules,
  SkillRestrictionDef,
} from "../../../types/Types"
import CharacterSkillEditorModal, { type CharacterSkillSavePayload } from "./CharacterSkillEditorModal"
import CharacterSkillTemplateModal from "./CharacterSkillTemplateModal"
import SkillCard from "../Catalog/skills/SkillCard"
import SkillDetailView from "../Catalog/skills/SkillDetailView"
import ContentDetailModal from "../../ui/ContentDetailModal"
import "../../styles/CharacterSkills.scss"

const EMPTY_SKILLS: SkillWithModules[] = []
const NO_PRICING_MODIFIERS: import("../../../services/catalogPricing").CatalogPricingModifier[] = []

interface EditTarget {
  characterSkill: CharacterSkill | null
  skill: SkillWithModules | null
}

export interface CharacterSkillTemplateRequirements {
  missingModules: { module: Module; cost: number | null; catalogName: string }[]
  missingRestrictions: { restrictionId: string; name: string; perk: Perk | null; levelCost: number; catalogName: string }[]
  totalCGCost: number
  skillSPCost: number
  canAcquire: boolean
  blockingReasons: string[]
}

interface ModulePurchase {
  module: Module
  catalogId: string
  cost: number
}

interface RestrictionPurchase {
  perk: Perk
  catalogId: string
  coreId: string
  levelCost: number
}

function mergeById<T extends { id: string }>(...lists: T[][]): T[] {
  return [...new Map(lists.flat().map((item) => [item.id, item])).values()]
}

function toRestrictionDef(perk: Perk): SkillRestrictionDef {
  return {
    id: perk.id,
    created_by: perk.created_by,
    creator_tag: perk.creator_tag,
    name: perk.name,
    description: perk.description,
    slots_bonus: perk.slots_bonus ?? 0,
    ep_cost: 0,
    no_passive: false,
  }
}

export default function CharacterSkills() {
  const { session } = useSession()
  const data = useCharacterStore((state) => state.data)
  const loadCharacter = useCharacterStore((state) => state.loadCharacter)
  const addSkill = useCharacterStore((state) => state.addSkill)
  const removeSkill = useCharacterStore((state) => state.removeSkill)
  const updateSkill = useCharacterStore((state) => state.updateSkill)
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
  const moduleToCatalogs = useCatalogStore((state) => state.moduleToCatalogs)
  const astralCores = useCatalogStore((state) => state.astralCores)
  const loadCatalogs = useCatalogStore((state) => state.loadCatalogs)

  const [extraModules, setExtraModules] = useState<Module[]>([])
  const [extraPerks, setExtraPerks] = useState<Perk[]>([])
  const [ownedDefinitionsLoading, setOwnedDefinitionsLoading] = useState(false)
  const [perkModuleRows, setPerkModuleRows] = useState<CharacterPerkModule[]>([])
  const [progressRows, setProgressRows] = useState<Awaited<ReturnType<typeof fetchCharacterConstellationProgress>>>([])
  const [referencesLoading, setReferencesLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [editTarget, setEditTarget] = useState<EditTarget | null>(null)
  const [templatePickerOpen, setTemplatePickerOpen] = useState(false)
  const [selectedDetail, setSelectedDetail] = useState<SkillWithModules | null>(null)
  const [draggingSkillIndex, setDraggingSkillIndex] = useState<number | null>(null)

  const character = data?.character
  const characterId = character?.id ?? null
  const ownerId = character?.user_id ?? character?.created_by ?? null
  const creatorIdentity = useMemo(() => getCreatorIdentity(session, false), [session])
  const creatorTag = creatorIdentity.creator_tag ?? null
  const catalogModuleIds = useMemo(() => new Set(catalogModules.map((module) => module.id)), [catalogModules])
  const catalogPerkIds = useMemo(() => new Set(catalogPerks.map((perk) => perk.id)), [catalogPerks])
  const ownedModuleIdsKey = [...new Set([
    ...(data?.modules ?? []).map((entry) => entry.module_id),
    ...perkModuleRows.map((entry) => entry.module_id),
  ])].filter((id) => !catalogModuleIds.has(id)).sort().join("|")
  const ownedPerkIdsKey = [...new Set((data?.perks ?? []).map((entry) => entry.perk_id))]
    .filter((id) => !catalogPerkIds.has(id)).sort().join("|")
  // A Compendium skill can reference a hidden Restriction perk. Resolve those
  // definitions too, otherwise the template preview can only show a raw ID
  // and the automatic acquisition planner cannot identify the required perk.
  const referencedRestrictionIdsKey = [...new Set(
    [...catalogSkills, ...userSkills].flatMap((skill) => skill.restriction_ids ?? []),
  )].sort().join("|")
  const extraPerkIdsKey = [...new Set([
    ...(ownedPerkIdsKey ? ownedPerkIdsKey.split("|") : []),
    ...(referencedRestrictionIdsKey ? referencedRestrictionIdsKey.split("|") : []),
  ])].filter((id) => !catalogPerkIds.has(id)).sort().join("|")
  const ownedCharacterPerkRowIds = useMemo(() => new Set((data?.perks ?? []).map((entry) => entry.id)), [data?.perks])

  useEffect(() => {
    let cancelled = false
    setReferencesLoading(true)
    void Promise.all([
      loadCatalogSkills(),
      ownerId ? loadUserSkills(ownerId) : Promise.resolve(),
      loadModules(),
      loadPerks(),
      loadCatalogs(),
      loadSkillRestrictionDefs(),
    ]).finally(() => {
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
    }).catch((fetchError) => {
      console.warn("Could not resolve all owned character skill definitions", fetchError)
    }).finally(() => {
      if (!cancelled) setOwnedDefinitionsLoading(false)
    })
    return () => { cancelled = true }
  }, [ownedModuleIdsKey, extraPerkIdsKey])

  useEffect(() => {
    if (!characterId) {
      setPerkModuleRows([])
      setProgressRows([])
      return
    }
    let cancelled = false
    void Promise.all([
      loadCharacterPerkModules(characterId, ownedCharacterPerkRowIds),
      fetchCharacterConstellationProgress(characterId),
    ]).then(([moduleRows, progress]) => {
      if (cancelled) return
      setPerkModuleRows(moduleRows)
      setProgressRows(progress)
    }).catch((loadError) => {
      console.error("Could not load character skill progression", loadError)
      if (!cancelled) setError("Some character skill data could not be loaded.")
    })
    return () => { cancelled = true }
  }, [characterId, ownedCharacterPerkRowIds])

  const modulesById = useMemo(() => Object.fromEntries(
    mergeById(catalogModules, extraModules).map((module) => [module.id, module]),
  ), [catalogModules, extraModules])
  const perks = useMemo(() => mergeById(catalogPerks, extraPerks), [catalogPerks, extraPerks])
  const perksById = useMemo(() => ({
    ...catalogPerkById,
    ...Object.fromEntries(perks.map((perk) => [perk.id, perk])),
  }), [catalogPerkById, perks])
  const allSkills = useMemo(() => mergeById(catalogSkills, userSkills), [catalogSkills, userSkills])
  const skillsById = useMemo(() => new Map(allSkills.map((skill) => [skill.id, skill])), [allSkills])

  const ownedModules = useMemo(() => {
    const ownedIds = new Set((data?.modules ?? []).map((entry) => entry.module_id))
    return [...ownedIds].map((id) => modulesById[id]).filter((module): module is Module => Boolean(module))
      .sort((a, b) => a.tier - b.tier || a.name.localeCompare(b.name))
  }, [data?.modules, modulesById])
  const allModules = useMemo(() => mergeById(catalogModules, extraModules).sort((a, b) => a.tier - b.tier || a.name.localeCompare(b.name)), [catalogModules, extraModules])

  const ownedRestrictionPerks = useMemo(() => {
    const ownedIds = new Set((data?.perks ?? []).map((entry) => entry.perk_id))
    return perks.filter((perk) => ownedIds.has(perk.id) && perk.perk_type === "Restricción")
  }, [data?.perks, perks])
  // The built-in skill restrictions (including Acción Doble and +PE) are
  // definitions in skill_restriction_defs, not character-owned Perk rows.
  // They are always selectable; custom Restriction perks still require ownership.
  const baseRestrictionDefinitions = useMemo(
    () => skillRestrictionDefs.filter((definition) => !perksById[definition.id]),
    [skillRestrictionDefs, perksById],
  )
  const ownedRestrictions = useMemo(
    () => mergeById(baseRestrictionDefinitions, ownedRestrictionPerks.map(toRestrictionDef)),
    [baseRestrictionDefinitions, ownedRestrictionPerks],
  )
  const spMultiplier = data
    ? getCharacterSkillSPMultiplier(data.perks, perks)
    : 1
  const availableSP = Number(data?.secondaryStats.sp ?? 0)

  const characterSkillViews = useMemo(() => {
    if (!data) return []
    return [...data.skills]
      .sort((a, b) => (a.sort_order ?? Number.MAX_SAFE_INTEGER) - (b.sort_order ?? Number.MAX_SAFE_INTEGER) || a.created_at.localeCompare(b.created_at))
      .flatMap((characterSkill) => {
        const definition = skillsById.get(characterSkill.base_skill_id)
        if (!definition) return []
        return [{
          characterSkill,
          skill: buildCharacterSkillView({ characterSkillId: characterSkill.id, definition, data, modulesById }),
        }]
      })
  }, [data, skillsById, modulesById])

  const perkGrantedSkills: PerkGrantedSkill[] = useMemo(() => data
    ? buildPerkGrantedSkills({ data, perks, perkModuleRows, modulesById })
    : [], [data, perks, perkModuleRows, modulesById])

  const restrictionDefinitions = useMemo(() => mergeById(
    skillRestrictionDefs,
    perks.filter((perk) => perk.perk_type === "Restricción").map(toRestrictionDef),
  ), [skillRestrictionDefs, perks])

  const CharacterSkillDetail = useMemo(() => function CharacterSkillDetailView({ item }: { item: SkillWithModules }) {
    return <SkillDetailView item={item} restrictionDefinitions={restrictionDefinitions} />
  }, [restrictionDefinitions])

  const getTemplateRequirements = useCallback((skill: SkillWithModules): CharacterSkillTemplateRequirements => {
    const blockingReasons: string[] = []
    const ownedModuleIds = new Set((data?.modules ?? []).map((entry) => entry.module_id))
    const ownedRestrictionIds = new Set(ownedRestrictions.map((restriction) => restriction.id))
    const modulePurchases: ModulePurchase[] = []
    const missingModules: CharacterSkillTemplateRequirements["missingModules"] = []
    const uniqueModules = [...new Map(skill.modules.filter((slot) => Boolean(slot?.module)).map((slot) => [slot!.module_id, slot!.module])).values()]

    for (const module of uniqueModules) {
      if (ownedModuleIds.has(module.id)) continue
      const choices = (moduleToCatalogs[module.id] ?? [])
        .filter((catalog) => catalog.is_central !== true && (catalog.modules ?? []).includes(module.id))
        .map((catalog) => ({
          catalog,
          cost: calculateCatalogItemPrice({
            tier: module.tier,
            catalogId: catalog.id,
            catalogs,
            category: "module",
            modifiers: NO_PRICING_MODIFIERS,
          }),
        }))
        .filter((choice) => choice.cost !== null)
        .sort((a, b) => (a.cost ?? Number.MAX_SAFE_INTEGER) - (b.cost ?? Number.MAX_SAFE_INTEGER))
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
    if (totalCGCost > Number(data?.secondaryStats.cg ?? 0)) {
      blockingReasons.push(`Not enough CG. The missing modules cost ${totalCGCost} CG.`)
    }

    const hasRestrictionAfterCopy = ownedRestrictionPerks.length > 0 || restrictionPurchases.length > 0
    const skillSPCost = skill.modules.reduce((sum, slot) => sum + (slot?.module?.tier ?? 0), 0) * (hasRestrictionAfterCopy ? 2 : 1)
    if (skillSPCost > Number(data?.secondaryStats.sp ?? 0)) {
      blockingReasons.push(`Not enough SP. Copying this skill costs ${skillSPCost} SP.`)
    }

    const projectedCgByCatalog = new Map<string, number>()
    for (const purchase of modulePurchases) {
      projectedCgByCatalog.set(purchase.catalogId, (projectedCgByCatalog.get(purchase.catalogId) ?? 0) + purchase.cost)
    }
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
      const levelsUsed = calculateCatalogLevelsUsed({
        catalogId,
        characterPerks: data?.perks ?? [],
        perks,
        cores: astralCores,
        statModifiers: data?.statModifiers ?? [],
        statTree: catalog.stat_tree,
      })
      const levelsNeeded = purchases.reduce((sum, purchase) => sum + purchase.levelCost, 0)
      if (levelsUsed + levelsNeeded > projectedLevels) {
        blockingReasons.push(`${catalog.name} needs ${levelsNeeded} more perk level(s); ${Math.max(0, projectedLevels - levelsUsed)} are available after the module purchases.`)
      }
    }

    return {
      missingModules,
      missingRestrictions,
      totalCGCost,
      skillSPCost,
      canAcquire: blockingReasons.length === 0,
      blockingReasons: [...new Set(blockingReasons)],
    }
  }, [data, ownedRestrictionPerks, ownedRestrictions, moduleToCatalogs, catalogs, perks, perksById, astralCores, progressRows, characterId])

  const findTemplatePurchases = useCallback((skill: SkillWithModules) => {
    const requirements = getTemplateRequirements(skill)
    const ownedModuleIds = new Set((data?.modules ?? []).map((entry) => entry.module_id))
    const ownedRestrictionIds = new Set(ownedRestrictions.map((restriction) => restriction.id))
    const modulePurchases: ModulePurchase[] = []
    const restrictionPurchases: RestrictionPurchase[] = []
    const uniqueModules = [...new Map(skill.modules.filter((slot) => Boolean(slot?.module)).map((slot) => [slot!.module_id, slot!.module])).values()]

    for (const module of uniqueModules) {
      if (ownedModuleIds.has(module.id)) continue
      const choice = (moduleToCatalogs[module.id] ?? [])
        .filter((catalog) => catalog.is_central !== true && (catalog.modules ?? []).includes(module.id))
        .map((catalog) => ({ catalog, cost: calculateCatalogItemPrice({ tier: module.tier, catalogId: catalog.id, catalogs, category: "module", modifiers: NO_PRICING_MODIFIERS }) }))
        .filter((entry) => entry.cost !== null)
        .sort((a, b) => (a.cost ?? Infinity) - (b.cost ?? Infinity))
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
  }, [getTemplateRequirements, data?.modules, ownedRestrictions, moduleToCatalogs, catalogs, perksById, astralCores])

  const syncAfterChange = useCallback(() => {
    if (!ownerId) return
    // Character skill rows are committed to IndexedDB first. Do not keep the
    // editor open or block the rest of the manager while the cloud sync runs.
    void runSync(ownerId).catch((syncError) => {
      console.warn("Character skill changes are saved locally and will sync later", syncError)
      setNotice("Saved locally. Changes will sync when the connection is available.")
    })
  }, [ownerId])

  const handleUseTemplate = (skill: SkillWithModules) => {
    setTemplatePickerOpen(false)
    setEditTarget({ characterSkill: null, skill })
  }

  const handleAcquireAndUseTemplate = async (skill: SkillWithModules) => {
    if (!character || !ownerId) throw new Error("Select a character before copying a skill.")
    const plan = findTemplatePurchases(skill)
    setError(null)
    setNotice(null)
    for (const purchase of plan.modulePurchases) {
      await purchaseCharacterModule({
        characterId: character.id,
        moduleId: purchase.module.id,
        catalogId: purchase.catalogId,
        modifiers: NO_PRICING_MODIFIERS,
      })
    }
    for (const purchase of plan.restrictionPurchases) {
      await purchaseCharacterPerk({
        characterId: character.id,
        perkId: purchase.perk.id,
        coreId: purchase.coreId,
        catalogId: purchase.catalogId,
      })
    }
    const requiredModuleIds = skill.modules.map((slot) => slot?.module_id).filter((id): id is string => Boolean(id))
    const [fetchedModules, fetchedPerks] = await Promise.all([
      requiredModuleIds.length ? fetchModulesByIds(requiredModuleIds) : Promise.resolve([]),
      plan.restrictionPurchases.length
        ? fetchPerksByIds(plan.restrictionPurchases.map((purchase) => purchase.perk.id))
        : Promise.resolve([]),
    ])
    setExtraModules((current) => mergeById(current, fetchedModules))
    setExtraPerks((current) => mergeById(current, fetchedPerks))
    await loadCharacter(character.id)
    syncAfterChange()
    setTemplatePickerOpen(false)
    setEditTarget({ characterSkill: null, skill })
    setNotice("Missing modules and restriction perks were acquired. Finish the skill and save it to spend SP.")
  }

  const handleSave = async (payload: CharacterSkillSavePayload) => {
    if (!data || !characterId || !ownerId) throw new Error("Character data is unavailable.")
    const existingCharacterSkill = editTarget?.characterSkill ?? null
    const oldSPCost = existingCharacterSkill
      ? Number(existingCharacterSkill.sp_cost ?? ((editTarget?.skill?.spCost ?? 0) * spMultiplier))
      : 0
    const nextSP = availableSP - (payload.spCost - oldSPCost)
    if (nextSP < 0) throw new Error(`Not enough SP. ${payload.spCost} SP is required and ${availableSP} SP is available.`)

    const modules = payload.moduleIds.flatMap((moduleId, position) => {
      if (!moduleId) return []
      const module = modulesById[moduleId]
      if (!module || !ownedModules.some((owned) => owned.id === moduleId)) {
        throw new Error("A selected module is no longer in this character's Self Core.")
      }
      return [{ id: crypto.randomUUID(), module_id: moduleId, position, sp_cost: module.tier }]
    })
    const missingRestriction = payload.restrictionIds.find((id) => !ownedRestrictions.some((restriction) => restriction.id === id))
    if (missingRestriction) throw new Error("A selected restriction is no longer in this character's Self Core.")

    await saveSkill({
      id: payload.skillId,
      created_by: ownerId,
      creator_tag: creatorTag,
      name: payload.name,
      description: payload.description,
      source: "core",
      stat_a: payload.statA,
      stat_b: payload.statB,
      slots: payload.slots,
      sp_cost: payload.baseSPCost,
      ep_cost: payload.epCost,
      modules,
      restrictions: payload.restrictionIds,
      status: payload.publish ? "active" : "hidden",
    })

    let characterSkillId: string
    if (existingCharacterSkill) {
      characterSkillId = existingCharacterSkill.id
      await updateSkill(existingCharacterSkill.id, { base_skill_id: payload.skillId, sp_cost: payload.spCost })
    } else {
      const nextOrder = Math.max(-1, ...data.skills.map((skill) => skill.sort_order ?? -1)) + 1
      characterSkillId = await addSkill({
        character_id: characterId,
        base_skill_id: payload.skillId,
        sort_order: nextOrder,
        sp_cost: payload.spCost,
      })
    }

    // Replace the character-specific module/restriction links, queuing deletes
    // for the old rows so remote slots cannot linger after an edit.
    const oldModules = data.skillModules.filter((row) => row.character_skill_id === characterSkillId)
    const oldRestrictions = data.skillRestrictions.filter((row) => row.character_skill_id === characterSkillId)
    for (const row of oldModules) await removeSkillModule(row.id)
    for (const row of oldRestrictions) await removeSkillRestriction(row.id)
    for (const entry of modules) {
      await addSkillModule({
        character_skill_id: characterSkillId,
        module_id: entry.module_id,
        position: entry.position,
        sp_cost: entry.sp_cost,
      })
    }
    for (const restrictionId of payload.restrictionIds) {
      await addSkillRestriction({ character_skill_id: characterSkillId, restriction_id: restrictionId })
    }
    await updateSecondaryStats({ sp: nextSP })
    if (ownerId) await loadUserSkills(ownerId, true)
    await loadCharacter(characterId)
    syncAfterChange()
    setEditTarget(null)
    setNotice(`${payload.name} saved · ${payload.spCost} SP spent.`)
  }

  const handleDeleteSkill = async (characterSkill: CharacterSkill, skill: SkillWithModules) => {
    if (!data || !characterId) return
    await removeSkill(characterSkill.id)
    const refundedSP = Number(characterSkill.sp_cost ?? skill.spCost)
    await updateSecondaryStats({ sp: availableSP + refundedSP })
    await loadCharacter(characterId)
    syncAfterChange()
    setEditTarget(null)
    setNotice(`${skill.name} removed. ${refundedSP} SP refunded.`)
  }

  const orderedSkills = characterSkillViews
  const moveSkill = async (from: number, to: number) => {
    if (to < 0 || to >= orderedSkills.length) return
    const next = [...orderedSkills]
    const [moved] = next.splice(from, 1)
    next.splice(to, 0, moved)
    for (const [index, entry] of next.entries()) {
      await updateSkill(entry.characterSkill.id, { sort_order: index })
    }
    syncAfterChange()
  }

  if (!data) return <p className="character-section-empty">Select a character to manage its skills.</p>

  const skillTemplateList = catalogSkills.filter((skill) => skill.source === "core")

  return (
    <div className="character-skills-page">
      <header className="character-skills-heading">
        <div>
          <span className="character-section-eyebrow">Character abilities</span>
          <h3>Skills</h3>
          <p>Build skills using this character's Self Core modules and available restrictions.</p>
        </div>
        <div className="character-skills-balance"><span>Available SP</span><strong>{availableSP}</strong></div>
      </header>

      <div className="character-skills-toolbar">
        <span className="character-skills-cost-note">Module tiers determine SP cost{spMultiplier > 1 ? " · Restrictions double skill SP costs" : ""}.</span>
        <div className="character-skills-toolbar-actions">
          <button type="button" className="character-skill-template-button" onClick={() => setTemplatePickerOpen(true)} disabled={referencesLoading || ownedDefinitionsLoading || !skillRestrictionsLoaded || skillTemplateList.length === 0}>Copy from Compendium</button>
          <button type="button" className="character-skill-create-button" onClick={() => setEditTarget({ characterSkill: null, skill: null })} disabled={referencesLoading || ownedDefinitionsLoading || !skillRestrictionsLoaded}>＋ New skill</button>
        </div>
      </div>

      {error && <p className="character-skills-message is-error" role="alert">{error}</p>}
      {notice && <p className="character-skills-message" role="status">{notice}</p>}
      {(referencesLoading || ownedDefinitionsLoading || !skillRestrictionsLoaded) && <p className="character-skills-empty">Loading skill catalogue and Self Core inventory…</p>}

      {perkGrantedSkills.length > 0 && (
        <section className="character-skills-group">
          <header><h4>Skills from perks</h4><span>Abilities built from modules assigned to perks in the Self Core.</span></header>
          <div className="character-skills-grid character-skills-grid--perks">
            {perkGrantedSkills.map(({ perkId, skill }) => (
              <div className="character-skill-card-wrap is-perk-skill" key={perkId}>
                <SkillCard item={skill} selected={false} onClick={() => setSelectedDetail(skill)} />
                <span className="character-skill-card-origin">Granted by perk</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="character-skills-group">
        <header><h4>Character skills</h4><span>{orderedSkills.length} skill{orderedSkills.length === 1 ? "" : "s"}</span></header>
        {orderedSkills.length === 0 ? (
          <div className="character-skills-empty-state"><p>No character skills yet.</p><span>Create one from scratch or use a Compendium skill as a template.</span></div>
        ) : (
          <div className="character-skills-grid">
            {orderedSkills.map(({ characterSkill, skill }, index) => (
              <article
                className="character-skill-card-wrap"
                key={characterSkill.id}
                draggable
                onDragStart={(event) => {
                  event.dataTransfer.setData("text/plain", String(index))
                  event.dataTransfer.effectAllowed = "move"
                  setDraggingSkillIndex(index)
                }}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault()
                  const from = Number(event.dataTransfer.getData("text/plain"))
                  if (Number.isInteger(from)) void moveSkill(from, index)
                  setDraggingSkillIndex(null)
                }}
                onDragEnd={() => setDraggingSkillIndex(null)}
              >
                <div className={draggingSkillIndex === index ? "is-dragging" : ""}>
                  <SkillCard item={skill} selected={false} onClick={() => setSelectedDetail(skill)} />
                </div>
                <div className="character-skill-card-actions">
                  <button type="button" onClick={() => void moveSkill(index, index - 1)} disabled={index === 0} aria-label="Move skill up" title="Move up">↑</button>
                  <button type="button" onClick={() => void moveSkill(index, index + 1)} disabled={index === orderedSkills.length - 1} aria-label="Move skill down" title="Move down">↓</button>
                  <button type="button" className="character-skill-edit-button" onClick={() => setEditTarget({ characterSkill, skill })}>Edit</button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {editTarget && ownerId && (
        <CharacterSkillEditorModal
          key={`${editTarget.characterSkill?.id ?? "new"}:${editTarget.skill?.id ?? "blank"}`}
          initialData={editTarget.skill}
          isEditing={Boolean(editTarget.characterSkill)}
          ownerId={ownerId}
          previousSPCost={editTarget.characterSkill
            ? Number(editTarget.characterSkill.sp_cost ?? ((editTarget.skill?.spCost ?? 0) * spMultiplier))
            : 0}
          ownedModules={ownedModules}
          allModules={allModules}
          ownedRestrictions={ownedRestrictions}
          spMultiplier={spMultiplier}
          availableSP={availableSP}
          onSave={handleSave}
          onDelete={editTarget.characterSkill && editTarget.skill
            ? () => handleDeleteSkill(editTarget.characterSkill as CharacterSkill, editTarget.skill as SkillWithModules)
            : undefined}
          onClose={() => setEditTarget(null)}
        />
      )}

      {templatePickerOpen && (
        <CharacterSkillTemplateModal
          skills={skillTemplateList}
          restrictionDefinitions={restrictionDefinitions}
          getRequirements={getTemplateRequirements}
          onUse={handleUseTemplate}
          onAcquireAndUse={handleAcquireAndUseTemplate}
          onClose={() => setTemplatePickerOpen(false)}
        />
      )}

      <ContentDetailModal item={selectedDetail} DetailView={CharacterSkillDetail} onClose={() => setSelectedDetail(null)} />
    </div>
  )
}
