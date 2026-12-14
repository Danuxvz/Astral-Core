import { create } from "zustand"
import { fetchCatalogs } from "../../services/CatalogService"
import { fetchAstralCores } from "../../services/AstralCoreService"
import type { AstralCore, Catalog } from "../../types/Types"

const EMPTY: Catalog[] = []

function buildModuleIndex(catalogs: Catalog[]): Record<string, Catalog[]> {
  const map: Record<string, Catalog[]> = {}
  for (const catalog of catalogs) {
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

interface CatalogStore {
  catalogs: Catalog[]
  catalogById: Record<string, Catalog>
  moduleToCatalogs: Record<string, Catalog[]>

  astralCores: AstralCore[]
  astralCoreById: Record<string, AstralCore>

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