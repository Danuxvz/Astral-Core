import { create } from "zustand"
import { fetchSkillRestrictionDefinitions } from "../../services/SkillRestrictionService"
import type { SkillRestrictionDef } from "../../types/Types"

interface SkillRestrictionStore {
  defs: SkillRestrictionDef[]
  baseDefs: SkillRestrictionDef[]
  byId: Record<string, SkillRestrictionDef>
  loaded: boolean
  isLoading: boolean
  error: string | null

  load: (force?: boolean) => Promise<void>
  get: (id: string) => SkillRestrictionDef | undefined
}

export const useSkillRestrictionStore = create<SkillRestrictionStore>(
  (set, get) => ({
    defs: [],
    baseDefs: [],
    byId: {},
    loaded: false,
    isLoading: false,
    error: null,

    load: async (force = false) => {
      if (get().isLoading) return
      if (get().loaded && !force) return

      set({ isLoading: true, error: null })
      try {
        const { defs, baseDefs } = await fetchSkillRestrictionDefinitions()
        const byId: Record<string, SkillRestrictionDef> = {}
        for (const d of defs) byId[d.id] = d
        set({ defs, baseDefs, byId, loaded: true, isLoading: false })
      } catch (err) {
        set({ error: String(err), isLoading: false })
      }
    },

    get: (id) => get().byId[id],
  })
)