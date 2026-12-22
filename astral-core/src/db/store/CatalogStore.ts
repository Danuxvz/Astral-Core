import { create } from "zustand"
import { fetchCatalogs } from "../../services/CatalogService"
import { fetchAstralCores } from "../../services/AstralCoreService"
import type { AstralCore, Catalog } from "../../types/Types"

const EMPTY: Catalog[] = []
const EMPTY_CORES: AstralCore[] = []

/** Abismo is a mirror catalog: keep it in the catalog data for the wheel, but
 * never include it in ordinary module-to-catalog membership lists. */
export function isAbyssalCatalog(
  catalog: Catalog | null | undefined
): boolean {
  if (!catalog) return false
  const isCentral =
    (catalog as Catalog & { is_central?: boolean }).is_central === true
  return isCentral || catalog.name.trim().toLocaleLowerCase() === "abismo"
}

function buildModuleIndex(catalogs: Catalog[]): Record<string, Catalog[]> {
  const map: Record<string, Catalog[]> = {}
  for (const catalog of catalogs) {
    if (isAbyssalCatalog(catalog)) continue
    for (const moduleId of catalog.modules ?? []) {
      if (!map[moduleId]) map[moduleId] = []
      map[moduleId].push(catalog)
    }
  }
  return map
}

function buildCatalogById(catalogs: Catalog[]): Record<string, Catalog> {
  const map: Record<string, Catalog> = {}
  for (const c of catalogs) map[c.id] = c
  return map
}

function buildCoresByCatalog(
  cores: AstralCore[]
): Record<string, AstralCore[]> {
  const map: Record<string, AstralCore[]> = {}
  for (const ac of cores) {
    if (!ac.catalog_id) continue
    if (!map[ac.catalog_id]) map[ac.catalog_id] = []
    map[ac.catalog_id].push(ac)
  }
  for (const list of Object.values(map)) {
    list.sort((a, b) => {
      const as = a.sort_order ?? 999
      const bs = b.sort_order ?? 999
      if (as !== bs) return as - bs
      return a.name.localeCompare(b.name)
    })
  }
  return map
}

interface CatalogStore {
  /** All catalogs, including Abismo. Needed by the constellation wheel. */
  catalogs: Catalog[]
  catalogById: Record<string, Catalog>
  /** Ordinary memberships only. Abismo is intentionally omitted. */
  moduleToCatalogs: Record<string, Catalog[]>

  astralCores: AstralCore[]
  astralCoreById: Record<string, AstralCore>
  coresByCatalog: Record<string, AstralCore[]>

  loaded: boolean
  isLoading: boolean
  error: string | null

  loadCatalogs: (force?: boolean) => Promise<void>
  getCatalogsForModule: (moduleId: string) => Catalog[]
  getAstralCore: (id: string | null | undefined) => AstralCore | undefined
}

export const useCatalogStore = create<CatalogStore>((set, get) => ({
  catalogs: [],
  catalogById: {},
  moduleToCatalogs: {},
  astralCores: [],
  astralCoreById: {},
  coresByCatalog: {},
  loaded: false,
  isLoading: false,
  error: null,

  loadCatalogs: async (force = false) => {
    if (get().isLoading) return
    if (get().loaded && !force) return

    set({ isLoading: true, error: null })
    try {
      const [catalogs, astralCores] = await Promise.all([
        fetchCatalogs(),
        fetchAstralCores(),
      ])

      const astralCoreById: Record<string, AstralCore> = {}
      for (const ac of astralCores) astralCoreById[ac.id] = ac

      set({
        catalogs,
        catalogById: buildCatalogById(catalogs),
        moduleToCatalogs: buildModuleIndex(catalogs),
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

  getAstralCore: (id) => (id ? get().astralCoreById[id] : undefined),
}))

export function useCatalogsForModule(moduleId: string): Catalog[] {
  return useCatalogStore((s) => s.moduleToCatalogs[moduleId] ?? EMPTY)
}

export function useAstralCoreById(
  id: string | null | undefined
): AstralCore | undefined {
  return useCatalogStore((s) => (id ? s.astralCoreById[id] : undefined))
}

export function useCatalogById(
  id: string | null | undefined
): Catalog | undefined {
  return useCatalogStore((s) => (id ? s.catalogById[id] : undefined))
}

export function useCoresForCatalog(catalogId: string): AstralCore[] {
  return useCatalogStore((s) => s.coresByCatalog[catalogId] ?? EMPTY_CORES)
}
