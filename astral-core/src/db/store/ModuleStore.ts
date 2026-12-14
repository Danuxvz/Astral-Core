import { create } from "zustand"
import { fetchModules } from "../../services/ModuleService"
import type { Module } from "../../types/Types"

interface ModuleStore {
  modules: Module[]
  byId: Record<string, Module>
  loaded: boolean
  isLoading: boolean
  error: string | null

  load: (force?: boolean) => Promise<void>
  get: (id: string) => Module | undefined
}

export const useModuleStore = create<ModuleStore>((set, get) => ({
  modules: [],
  byId: {},
  loaded: false,
  isLoading: false,
  error: null,

  load: async (force = false) => {
    if (get().isLoading) return
    if (get().loaded && !force) return

    set({ isLoading: true, error: null })
    try {
      const modules = await fetchModules()
      const byId: Record<string, Module> = {}
      for (const m of modules) byId[m.id] = m
      set({ modules, byId, loaded: true, isLoading: false })
    } catch (err) {
      set({ error: String(err), isLoading: false })
    }
  },

  get: (id) => get().byId[id],
}))