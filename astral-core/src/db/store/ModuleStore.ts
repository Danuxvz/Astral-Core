import { create } from "zustand"
import { fetchModules } from "../../services/ModuleService"
import type { Module } from "../../types/Types"
import { useSkillStore } from "./SkillStore"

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
      for (const module of modules) byId[module.id] = module
      set({ modules, byId, loaded: true, isLoading: false })

      // Skills contain embedded module snapshots. Refresh their shared Zustand
      // records whenever the module catalogue is refreshed, so EP costs,
      // restriction tags, and module descriptions stay in sync across views.
      await useSkillStore.getState().refreshLoadedSkills()
    } catch (error) {
      set({ error: String(error), isLoading: false })
    }
  },

  get: (id) => get().byId[id],
}))
