import { create } from "zustand"
import { fetchCatalogs } from "../../services/CatalogService"
import { fetchAstralCores } from "../../services/AstralCoreService"
import type { AstralCore, Catalog } from "../../types/Types"

const EMPTY: Catalog[] = []
const EMPTY_CORES: AstralCore[] = []

export function isAbyssalCatalog(
  catalog: Pick<Catalog, "is_central" | "name"> | null | undefined
): boolean {
  return Boolean(
    catalog &&
      (catalog.is_central === true || catalog.name.trim().toLowerCase() === "abismo")
  )
}

function orderNormalCatalogs(catalogs: Catalog[]): Catalog[] {
  return [...catalogs].sort((a, b) => {
    const aPosition = a.alignment_position ?? 999
    const bPosition = b.alignment_position ?? 999
    return aPosition - bPosition || a.name.localeCompare(b.name)
  })
}

/** Normal constellation ownership excludes Abismo, which mirrors every module. */
function buildModuleIndex(catalogs: Catalog[]): Record<string, Catalog[]> {
  const map: Record<string, Catalog[]> = {}
  for (const catalog of catalogs) {
    if (isAbyssalCatalog(catalog)) continue
    for (const moduleId of catalog.modules ?? []) {
      if (!map[moduleId]) map[moduleId] = []
      map[moduleId].push(catalog)
    }
  }
  for (const list of Object.values(map)) {
    list.sort((a, b) => {
      const aPosition = a.alignment_position ?? 999
      const bPosition = b.alignment_position ?? 999
      return aPosition - bPosition || a.name.localeCompare(b.name)
    })
  }
  return map
}

/** Preserve Abismo membership separately for contexts that explicitly use it. */
function buildAbyssalModuleIndex(catalogs: Catalog[]): Record<string, true> {
  const map: Record<string, true> = {}
  for (const catalog of catalogs) {
    if (!isAbyssalCatalog(catalog)) continue
    for (const moduleId of catalog.modules ?? []) map[moduleId] = true
  }
  return map
}

function buildCatalogById(catalogs: Catalog[]): Record<string, Catalog> {
  const map: Record<string, Catalog> = {}
  for (const catalog of catalogs) map[catalog.id] = catalog
  return map
}

function buildCoresByCatalog(cores: AstralCore[]): Record<string, AstralCore[]> {
  const map: Record<string, AstralCore[]> = {}
  for (const core of cores) {
    if (!core.catalog_id) continue
    if (!map[core.catalog_id]) map[core.catalog_id] = []
    map[core.catalog_id].push(core)
  }
  for (const list of Object.values(map)) {
    list.sort((a, b) => {
      const aOrder = a.sort_order ?? 999
      const bOrder = b.sort_order ?? 999
      return aOrder - bOrder || a.name.localeCompare(b.name)
    })
  }
  return map
}

interface CatalogStore {
  catalogs: Catalog[]
  catalogById: Record<string, Catalog>
  moduleToCatalogs: Record<string, Catalog[]>
  abyssalCatalog: Catalog | null
  abyssalModuleIds: Record<string, true>
  astralCores: AstralCore[]
  astralCoreById: Record<string, AstralCore>
  coresByCatalog: Record<string, AstralCore[]>
  loaded: boolean
  isLoading: boolean
  error: string | null
  loadCatalogs: (force?: boolean) => Promise<void>
  getCatalogsForModule: (moduleId: string) => Catalog[]
  isModuleAbyssal: (moduleId: string) => boolean
  getAstralCore: (id: string | null | undefined) => AstralCore | undefined
}

export const useCatalogStore = create<CatalogStore>((set, get) => ({
  catalogs: [],
  catalogById: {},
  moduleToCatalogs: {},
  abyssalCatalog: null,
  abyssalModuleIds: {},
  astralCores: [],
  astralCoreById: {},
  coresByCatalog: {},
  loaded: false,
  isLoading: false,
  error: null,

  loadCatalogs: async (force = false) => {
    if (get().isLoading || (get().loaded && !force)) return
    set({ isLoading: true, error: null })
    try {
      const [catalogs, astralCores] = await Promise.all([
        fetchCatalogs(),
        fetchAstralCores(),
      ])
      const astralCoreById: Record<string, AstralCore> = {}
      for (const core of astralCores) astralCoreById[core.id] = core

      const abyssalCatalog =
        catalogs.find((catalog) => catalog.is_central === true) ??
        catalogs.find((catalog) => isAbyssalCatalog(catalog)) ??
        null

      set({
        catalogs,
        catalogById: buildCatalogById(catalogs),
        moduleToCatalogs: buildModuleIndex(catalogs),
        abyssalCatalog,
        abyssalModuleIds: buildAbyssalModuleIndex(catalogs),
        astralCores,
        astralCoreById,
        coresByCatalog: buildCoresByCatalog(astralCores),
        loaded: true,
        isLoading: false,
      })
    } catch (err) {
      set({ error: String(err), isLoading: false })
    }
  },

  getCatalogsForModule: (moduleId) =>
    get().moduleToCatalogs[moduleId] ?? EMPTY,
  isModuleAbyssal: (moduleId) => Boolean(get().abyssalModuleIds[moduleId]),
  getAstralCore: (id) => (id ? get().astralCoreById[id] : undefined),
}))

export function useCatalogsForModule(moduleId: string): Catalog[] {
  return useCatalogStore((state) => state.moduleToCatalogs[moduleId] ?? EMPTY)
}

export function useIsModuleAbyssal(moduleId: string): boolean {
  return useCatalogStore((state) => Boolean(state.abyssalModuleIds[moduleId]))
}

export function useAstralCoreById(
  id: string | null | undefined
): AstralCore | undefined {
  return useCatalogStore((state) => (id ? state.astralCoreById[id] : undefined))
}

export function useCatalogById(
  id: string | null | undefined
): Catalog | undefined {
  return useCatalogStore((state) => (id ? state.catalogById[id] : undefined))
}

export function useCoresForCatalog(catalogId: string): AstralCore[] {
  return useCatalogStore((state) => state.coresByCatalog[catalogId] ?? EMPTY_CORES)
}

export function useAbyssalCatalog(): Catalog | null {
  return useCatalogStore((state) => state.abyssalCatalog)
}

export { orderNormalCatalogs }
