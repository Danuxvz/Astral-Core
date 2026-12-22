import { supabase } from "../db/Supabase"
import type {
  AstralCore,
  Catalog,
  Module,
  Perk,
  StatUpgrade,
} from "../types/Types"

export interface AdminAstralCoreData {
  astralCores: AstralCore[]
  catalogs: Catalog[]
  modules: Module[]
  perks: Perk[]
}

export interface AdminAstralCorePayload {
  id: string
  created_by: string
  creator_tag?: string | null
  name: string
  description: string
  catalog_id: string | null
  icon: string | null
  sort_order: number | null
  unlock_rewards: string | null
  stat_upgrades: Record<string, StatUpgrade[]>
  unlock_rewards_config?: { creation_module_ids: string[]; unlock_module_ids: string[]; unlock_perk_id: string | null }
}

export interface AdminCatalogPayload {
  id: string
  created_by: string
  creator_tag?: string | null
  name: string
  description: string
  modules: string[]
  perks: string[]
  color: string | null
  icon: string | null
  alignment_position: number | null
  is_central: boolean
  alignments: string[]
}

function normalizeStatUpgrades(raw: unknown): Record<string, StatUpgrade[]> {
  if (!raw || typeof raw !== "object") return {}

  const result: Record<string, StatUpgrade[]> = {}
  for (const [tier, entries] of Object.entries(raw as Record<string, unknown>)) {
    if (!Array.isArray(entries)) continue
    const valid = entries.filter((entry): entry is StatUpgrade => {
      if (!entry || typeof entry !== "object") return false
      const candidate = entry as Partial<StatUpgrade>
      return typeof candidate.stat === "string" &&
        typeof candidate.value === "number" &&
        Number.isFinite(candidate.value)
    })
    if (valid.length > 0) result[tier] = valid
  }
  return result
}

function mapCore(row: Record<string, unknown>): AstralCore {
  return {
    ...row,
    id: String(row.id),
    created_by: String(row.created_by ?? "system"),
    name: String(row.name ?? ""),
    description: String(row.description ?? ""),
    contentType: "astral_core",
    catalog_id: (row.catalog_id as string | null | undefined) ?? null,
    icon: (row.icon as string | null | undefined) ?? undefined,
    sort_order: (row.sort_order as number | null | undefined) ?? undefined,
    unlock_rewards: (row.unlock_rewards as string | null | undefined) ?? null,
    stat_upgrades: normalizeStatUpgrades(row.stat_upgrades),
    unlock_rewards_config: (row.unlock_rewards_config as any) ?? { creation_module_ids: [], unlock_module_ids: [], unlock_perk_id: null },
  } as AstralCore
}

function mapCatalog(row: Record<string, unknown>): Catalog {
  return {
    ...row,
    id: String(row.id),
    created_by: String(row.created_by ?? "system"),
    name: String(row.name ?? ""),
    description: String(row.description ?? ""),
    contentType: "catalog",
    modules: Array.isArray(row.modules) ? row.modules as string[] : [],
    perks: Array.isArray(row.perks) ? row.perks as string[] : [],
    alignments: Array.isArray(row.alignments) ? row.alignments as string[] : [],
    color: (row.color as string | null | undefined) ?? null,
    icon: (row.icon as string | null | undefined) ?? null,
    alignment_position: (row.alignment_position as number | null | undefined) ?? null,
    is_central: row.is_central === true,
  } as Catalog
}

function mapModule(row: Record<string, unknown>): Module {
  return { ...row, contentType: "module" } as Module
}

function mapPerk(row: Record<string, unknown>): Perk {
  return { ...row, contentType: "perk" } as Perk
}

/** Fetch uncached rows, including hidden entries, for the admin workbench. */
export async function fetchAdminAstralCoreData(): Promise<AdminAstralCoreData> {
  const [coresResult, catalogsResult, modulesResult, perksResult] = await Promise.all([
    supabase.from("astral_cores").select("*").order("sort_order", { ascending: true }).order("name", { ascending: true }),
    supabase.from("catalogs").select("*").order("alignment_position", { ascending: true }).order("name", { ascending: true }),
    supabase.from("modules").select("*").order("tier", { ascending: true }).order("name", { ascending: true }),
    supabase.from("perks").select("*").order("tier", { ascending: true }).order("name", { ascending: true }),
  ])

  const firstError = coresResult.error || catalogsResult.error || modulesResult.error || perksResult.error
  if (firstError) throw firstError

  return {
    astralCores: ((coresResult.data ?? []) as Record<string, unknown>[]).map(mapCore),
    catalogs: ((catalogsResult.data ?? []) as Record<string, unknown>[]).map(mapCatalog),
    modules: ((modulesResult.data ?? []) as Record<string, unknown>[]).map(mapModule),
    perks: ((perksResult.data ?? []) as Record<string, unknown>[]).map(mapPerk),
  }
}

export async function saveAdminAstralCore(payload: AdminAstralCorePayload): Promise<void> {
  const { error } = await supabase.from("astral_cores").upsert({
    id: payload.id,
    created_by: payload.created_by,
    creator_tag: payload.creator_tag ?? null,
    name: payload.name,
    description: payload.description,
    content_type: "astral_core",
    catalog_id: payload.catalog_id,
    icon: payload.icon,
    sort_order: payload.sort_order,
    unlock_rewards: payload.unlock_rewards,
    stat_upgrades: payload.stat_upgrades,
    unlock_rewards_config: payload.unlock_rewards_config ?? { creation_module_ids: [], unlock_module_ids: [], unlock_perk_id: null },
    updated_at: new Date().toISOString(),
  })
  if (error) throw error
}

export async function saveAdminCatalog(payload: AdminCatalogPayload): Promise<void> {
  const { error } = await supabase.from("catalogs").upsert({
    id: payload.id,
    created_by: payload.created_by,
    creator_tag: payload.creator_tag ?? null,
    name: payload.name,
    description: payload.description,
    content_type: "catalog",
    modules: payload.modules,
    perks: payload.perks,
    color: payload.color,
    icon: payload.icon,
    alignment_position: payload.alignment_position,
    is_central: payload.is_central,
    alignments: payload.alignments,
    updated_at: new Date().toISOString(),
  })
  if (error) throw error
}

/** Keep a module in only one constellation, matching ModuleService behavior. */
export async function moveModulesIntoCatalog(
  targetCatalogId: string,
  selectedModuleIds: string[],
  catalogs: Catalog[]
): Promise<void> {
  const selected = new Set(selectedModuleIds)
  const target = catalogs.find((catalog) => catalog.id === targetCatalogId)
  const isAbyssalTarget = Boolean(target?.is_central) || target?.name.trim().toLowerCase() === "abismo"
  if (isAbyssalTarget) return
  for (const catalog of catalogs) {
    if (catalog.id === targetCatalogId || (catalog.is_central || catalog.name.trim().toLowerCase() === "abismo")) continue
    const next = (catalog.modules ?? []).filter((moduleId) => !selected.has(moduleId))
    if (next.length === (catalog.modules ?? []).length) continue

    const { error } = await supabase
      .from("catalogs")
      .update({ modules: next, updated_at: new Date().toISOString() })
      .eq("id", catalog.id)
    if (error) throw error
  }
}

/** Attach selected perks to a core and detach perks removed from that core. */
export async function saveCorePerkAssignments(
  coreId: string,
  selectedPerkIds: string[],
  previouslyAssignedPerkIds: string[]
): Promise<void> {
  const selected = Array.from(new Set(selectedPerkIds))
  const selectedSet = new Set(selected)
  const removed = previouslyAssignedPerkIds.filter((id) => !selectedSet.has(id))

  if (removed.length > 0) {
    const { error } = await supabase
      .from("perks")
      .update({ astral_core_id: null, updated_at: new Date().toISOString() })
      .eq("astral_core_id", coreId)
      .in("id", removed)
    if (error) throw error
  }

  if (selected.length > 0) {
    const { error } = await supabase
      .from("perks")
      .update({ astral_core_id: coreId, updated_at: new Date().toISOString() })
      .in("id", selected)
    if (error) throw error
  }
}

export async function deleteAdminAstralCore(id: string): Promise<void> {
  const { error: perkError } = await supabase
    .from("perks")
    .update({ astral_core_id: null, updated_at: new Date().toISOString() })
    .eq("astral_core_id", id)
  if (perkError) throw perkError

  const { error } = await supabase.from("astral_cores").delete().eq("id", id)
  if (error) throw error
}

export async function deleteAdminCatalog(id: string): Promise<void> {
  const { error: detachError } = await supabase
    .from("astral_cores")
    .update({ catalog_id: null, updated_at: new Date().toISOString() })
    .eq("catalog_id", id)
  if (detachError) throw detachError

  const { error } = await supabase.from("catalogs").delete().eq("id", id)
  if (error) throw error
}

export function invalidateAdminStudioCaches(): void {
  localStorage.removeItem("astral_astral_cores_last_fetch")
  localStorage.removeItem("astral_catalogs_last_fetch")
  localStorage.removeItem("astral_modules_last_fetch")
  localStorage.removeItem("astral_perks_last_fetch")
}

/** Keep Abismo as a complete mirror catalog without stealing module membership. */
export async function syncAbyssalCatalogModules(moduleIds: string[], catalogs: Catalog[]): Promise<void> {
  const abyssal = catalogs.find((catalog) => (catalog.is_central || catalog.name.trim().toLowerCase() === "abismo"))
  if (!abyssal) return
  const next = Array.from(new Set(moduleIds))
  const current = abyssal.modules ?? []
  if (next.length === current.length && next.every((id) => current.includes(id))) return
  const { error } = await supabase.from("catalogs").update({ modules: next, updated_at: new Date().toISOString() }).eq("id", abyssal.id)
  if (error) throw error
}
