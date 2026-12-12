import { create } from "zustand"
import { fetchCatalogs } from "../../services/CatalogService"
import type { Catalog } from "../../types/Types"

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

interface CatalogStore {
  catalogs: Catalog[]
  moduleToCatalogs: Record<string, Catalog[]>
  loaded: boolean
  isLoading: boolean
  error: string | null

  loadCatalogs: (force?: boolean) => Promise<void>
  getCatalogsForModule: (moduleId: string) => Catalog[]
}

export const useCatalogStore = create<CatalogStore>((set, get) => ({
  catalogs: [],
  moduleToCatalogs: {},
  loaded: false,
  isLoading: false,
  error: null,

  loadCatalogs: async (force = false) => {
    if (get().isLoading) return
    if (get().loaded && !force) return

    set({ isLoading: true, error: null })
    try {
      const catalogs = await fetchCatalogs()
      set({
        catalogs,
        moduleToCatalogs: buildModuleIndex(catalogs),
        loaded: true,
        isLoading: false,
      })
    } catch (err) {
      set({ error: String(err), isLoading: false })
    }
  },

  getCatalogsForModule: (moduleId) =>
    get().moduleToCatalogs[moduleId] ?? EMPTY,
}))

export function useCatalogsForModule(moduleId: string): Catalog[] {
  return useCatalogStore((s) => s.moduleToCatalogs[moduleId] ?? EMPTY)
}