import { supabase } from "../db/Supabase"
import { db } from "../db/Dexie"
import type { Module, ModuleVariantType } from "../types/Types"

const CACHE_KEY = "astral_modules_variant_v2_last_fetch"
const CACHE_TTL = 10 * 60 * 1000

function mapModuleRow(row: any): Module & { sync_status: "synced"; updated_at: string } {
  const { content_type, ...rest } = row
  return {
    ...rest,
    contentType: content_type ?? "module",
    variant_type: row.variant_type ?? "legacy",
    module_family_id: row.module_family_id ?? row.id,
    catalog_id: row.catalog_id ?? null,
    sync_status: "synced",
    updated_at: row.updated_at ?? new Date().toISOString(),
  }
}

export async function fetchModules(): Promise<Module[]> {
  const last = Number(localStorage.getItem(CACHE_KEY) || 0)
  const now = Date.now()
  if (now - last < CACHE_TTL) {
    const cached = await db.modules.toArray()
    if (cached.length > 0) return cached as unknown as Module[]
  }
  const { data, error } = await supabase.from("modules").select("*").eq("status", "active").order("name", { ascending: true })
  if (error) {
    console.error("Failed to fetch modules", error)
    const cached = await db.modules.toArray()
    return cached as unknown as Module[]
  }
  if (data) {
    const rows = data.map(mapModuleRow)
    await db.modules.clear()
    await db.modules.bulkPut(rows)
    localStorage.setItem(CACHE_KEY, String(now))
    return rows
  }
  return []
}

/** Modules that have an actual catalog placement; No Catalog and legacy rows remain available to editors and old character references, but are not public catalog entries. */
export async function fetchCatalogModules(): Promise<Module[]> {
  const modules = await fetchModules()
  return modules.filter((module) => module.variant_type === "catalog" || module.variant_type === "abyssal")
}

/** Resolves owned module definitions, including variants that are not public. */
export async function fetchModulesByIds(ids: string[]): Promise<Module[]> {
  const uniqueIds = [...new Set(ids.filter(Boolean))]
  if (uniqueIds.length === 0) return []
  const cached = await db.modules.where("id").anyOf(uniqueIds).toArray()
  const cachedIds = new Set(cached.map((module) => module.id))
  const missingIds = uniqueIds.filter((id) => !cachedIds.has(id))
  if (missingIds.length === 0) return cached as unknown as Module[]
  const { data, error } = await supabase.from("modules").select("*").in("id", missingIds)
  if (error) {
    console.error("Failed to resolve owned module definitions", error)
    return cached as unknown as Module[]
  }
  const fetched = (data ?? []).map(mapModuleRow)
  if (fetched.length) await db.modules.bulkPut(fetched)
  return [...(cached as unknown as Module[]), ...fetched]
}

export async function fetchUserModules(userId: string): Promise<Module[]> {
  const { data, error } = await supabase.from("modules").select("*").eq("created_by", userId).order("name", { ascending: true })
  if (error) {
    console.error("Failed to fetch user modules", error)
    return []
  }
  return (data ?? []).map(mapModuleRow)
}

/** A variant belongs to exactly one catalog, or to no catalog. */
async function syncModuleCatalog(moduleId: string, targetCatalogId: string | null): Promise<void> {
  const { data: catalogs, error } = await supabase.from("catalogs").select("id, modules")
  if (error) throw error
  for (const catalog of catalogs ?? []) {
    const modules: string[] = catalog.modules ?? []
    const shouldHave = catalog.id === targetCatalogId
    const currentlyHas = modules.includes(moduleId)
    if (currentlyHas === shouldHave) continue
    const next = shouldHave ? [...modules, moduleId] : modules.filter((id) => id !== moduleId)
    const { error: updateError } = await supabase.from("catalogs").update({ modules: next }).eq("id", catalog.id)
    if (updateError) throw updateError
  }
}

export interface SaveModulePayload {
  id: string
  created_by: string
  creator_tag?: string | null
  name: string
  description: string
  tags: string[]
  tier: number
  module_type: string
  icon: string
  icon_tint: boolean
  cost_tag?: string | null
  cost_value?: string | null
  range_type?: string | null
  range_value?: string | number | null
  duration?: string | null
  element?: string | null
  timing?: string | null
  status?: "active" | "hidden"
  catalog_id?: string | null
  module_family_id?: string
  variant_type?: ModuleVariantType
}

/**
 * Saves a single catalog-specific module variant. When the user changes the
 * source catalog while editing an existing module, a sibling variant is
 * created instead of overwriting the original catalog's data.
 */
export async function saveModule(payload: SaveModulePayload): Promise<string> {
  let targetCatalogIsCentral = false
  if (payload.catalog_id) {
    const { data: selectedCatalog, error: selectedCatalogError } = await supabase
      .from("catalogs").select("is_central").eq("id", payload.catalog_id).maybeSingle()
    if (selectedCatalogError) throw selectedCatalogError
    targetCatalogIsCentral = selectedCatalog?.is_central === true
  }
  const inferredType: ModuleVariantType = !payload.catalog_id ? "none" : targetCatalogIsCentral ? "abyssal" : "catalog"
  const current = await supabase.from("modules").select("id, module_family_id, variant_type, catalog_id").eq("id", payload.id).maybeSingle()
  if (current.error) throw current.error
  const variantType: ModuleVariantType = payload.variant_type ?? inferredType
  if (variantType === "catalog" && (!payload.catalog_id || targetCatalogIsCentral)) throw new Error("Choose a non-central constellation for this module variant.")
  if (variantType === "abyssal" && (!payload.catalog_id || !targetCatalogIsCentral)) throw new Error("The Abyssal variant must use the central catalog.")
  if (variantType === "none" && payload.catalog_id) throw new Error("A No Catalog variant cannot reference a constellation.")

  const familyId = payload.module_family_id || current.data?.module_family_id || payload.id
  let targetId = payload.id

  let siblingQuery = supabase.from("modules").select("id").eq("module_family_id", familyId).eq("variant_type", variantType)
  siblingQuery = payload.catalog_id ? siblingQuery.eq("catalog_id", payload.catalog_id) : siblingQuery.is("catalog_id", null)
  const { data: sibling, error: siblingError } = await siblingQuery.maybeSingle()
  if (siblingError) throw siblingError

  if (sibling?.id && sibling.id !== payload.id) {
    throw new Error("A variant for this catalog already exists. Open that variant from Module Studio to edit its separate tags, icon tint, and description.")
  }
  if (sibling?.id) targetId = sibling.id
  else if (current.data && (
    current.data.module_family_id !== familyId ||
    current.data.variant_type !== variantType ||
    (current.data.catalog_id ?? null) !== (payload.catalog_id ?? null)
  )) targetId = crypto.randomUUID()

  const moduleRecord = {
    id: targetId,
    module_family_id: familyId,
    variant_type: variantType,
    catalog_id: payload.catalog_id ?? null,
    created_by: payload.created_by,
    creator_tag: payload.creator_tag ?? null,
    name: payload.name,
    description: payload.description,
    content_type: "module",
    tags: payload.tags,
    tier: payload.tier,
    module_type: payload.module_type,
    icon: payload.icon,
    icon_tint: payload.icon_tint,
    cost_tag: payload.cost_tag ?? null,
    cost_value: payload.cost_value ?? null,
    range_type: payload.range_type ?? null,
    range_value: payload.range_value ?? null,
    duration: payload.duration ?? null,
    element: payload.element ?? null,
    timing: payload.timing ?? null,
    status: payload.status ?? "active",
    updated_at: new Date().toISOString(),
  }
  const { error } = await supabase.from("modules").upsert(moduleRecord)
  if (error) throw error
  await syncModuleCatalog(targetId, payload.catalog_id ?? null)

  // Every module family has generic and Abyssal siblings from its first save,
  // even when the first version is created directly inside an ordinary
  // constellation. These start as copies; subsequent edits remain independent.
  const { data: familyRows, error: familyRowsError } = await supabase
    .from("modules").select("variant_type, catalog_id").eq("module_family_id", familyId)
  if (familyRowsError) throw familyRowsError
  const { data: centralCatalog, error: centralCatalogError } = await supabase
    .from("catalogs").select("id").eq("is_central", true).maybeSingle()
  if (centralCatalogError) throw centralCatalogError
  if (!centralCatalog?.id) throw new Error("The central Abyssal catalog could not be found.")

  const hasNone = (familyRows ?? []).some((row) => row.variant_type === "none")
  if (!hasNone) {
    const noneId = crypto.randomUUID()
    const { error: noneError } = await supabase.from("modules").insert({
      ...moduleRecord,
      id: noneId,
      variant_type: "none",
      catalog_id: null,
      updated_at: new Date().toISOString(),
    })
    if (noneError) throw noneError
  }

  const hasAbyssal = (familyRows ?? []).some((row) => row.variant_type === "abyssal")
  if (!hasAbyssal) {
    const abyssalId = crypto.randomUUID()
    const { error: abyssalError } = await supabase.from("modules").insert({
      ...moduleRecord,
      id: abyssalId,
      variant_type: "abyssal",
      catalog_id: centralCatalog.id,
      updated_at: new Date().toISOString(),
    })
    if (abyssalError) throw abyssalError
    await syncModuleCatalog(abyssalId, centralCatalog.id)
  }

  localStorage.removeItem(CACHE_KEY)
  localStorage.removeItem("astral_catalogs_last_fetch")
  await db.modules.delete(targetId).catch(() => undefined)
  await db.modules.delete(payload.id).catch(() => undefined)
  return targetId
}

export async function deleteModule(id: string): Promise<void> {
  await syncModuleCatalog(id, null)
  const { error } = await supabase.from("modules").delete().eq("id", id)
  if (error) throw error
  localStorage.removeItem(CACHE_KEY)
  localStorage.removeItem("astral_catalogs_last_fetch")
  await db.modules.delete(id)
}
