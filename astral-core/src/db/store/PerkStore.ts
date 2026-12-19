import { create } from "zustand"
import { fetchPerks } from "../../services/PerkService"
import type { Perk } from "../../types/Types"

interface PerkStore {
  perks: Perk[]
  byId: Record<string, Perk>
  /** Reverse index: astral_core_id → perks belonging to that core. */
  byCore: Record<string, Perk[]>
  loaded: boolean
  isLoading: boolean
  error: string | null

  load: (force?: boolean) => Promise<void>
  get: (id: string) => Perk | undefined
  getByCore: (coreId: string) => Perk[]
}

export const usePerkStore = create<PerkStore>((set, get) => ({
  perks: [],
  byId: {},
  byCore: {},
  loaded: false,
  isLoading: false,
  error: null,

  load: async (force = false) => {
    if (get().isLoading) return
    if (get().loaded && !force) return

    set({ isLoading: true, error: null })
    try {
      const perks = await fetchPerks()
      const byId: Record<string, Perk> = {}
      const byCore: Record<string, Perk[]> = {}
      for (const p of perks) {
        byId[p.id] = p
        if (p.astral_core_id) {
          if (!byCore[p.astral_core_id]) byCore[p.astral_core_id] = []
          byCore[p.astral_core_id].push(p)
        }
      }
      set({ perks, byId, byCore, loaded: true, isLoading: false })
    } catch (err) {
      set({ error: String(err), isLoading: false })
    }
  },

  get: (id) => get().byId[id],
  getByCore: (coreId) => get().byCore[coreId] ?? [],
}))