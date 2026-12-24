import { create } from "zustand"
import {
  fetchAllSkillsFull,
  fetchUserSkillsFull,
} from "../../services/SkillService"
import type { SkillWithModules } from "../../types/Types"

const EMPTY_SKILLS: SkillWithModules[] = []
type UserLoading = Record<string, boolean>

interface SkillStore {
  catalogSkills: SkillWithModules[]
  userSkillsByUser: Record<string, SkillWithModules[]>
  catalogLoaded: boolean
  catalogLoading: boolean
  userLoading: UserLoading
  error: string | null
  loadCatalogSkills: (force?: boolean) => Promise<void>
  loadUserSkills: (userId: string, force?: boolean) => Promise<void>
  refreshLoadedSkills: () => Promise<void>
  getUserSkills: (userId: string) => SkillWithModules[]
}

export const useSkillStore = create<SkillStore>((set, get) => ({
  catalogSkills: EMPTY_SKILLS,
  userSkillsByUser: {},
  catalogLoaded: false,
  catalogLoading: false,
  userLoading: {},
  error: null,

  loadCatalogSkills: async (force = false) => {
    if (get().catalogLoading) return
    if (get().catalogLoaded && !force) return

    set({ catalogLoading: true, error: null })
    try {
      const catalogSkills = await fetchAllSkillsFull()
      set({ catalogSkills, catalogLoaded: true, catalogLoading: false })
    } catch (error) {
      set({ error: String(error), catalogLoading: false })
    }
  },

  loadUserSkills: async (userId, force = false) => {
    if (!userId || get().userLoading[userId]) return
    if (get().userSkillsByUser[userId] && !force) return

    set((state) => ({
      userLoading: { ...state.userLoading, [userId]: true },
      error: null,
    }))

    try {
      const skills = await fetchUserSkillsFull(userId)
      set((state) => ({
        userSkillsByUser: { ...state.userSkillsByUser, [userId]: skills },
        userLoading: { ...state.userLoading, [userId]: false },
      }))
    } catch (error) {
      set((state) => ({
        error: String(error),
        userLoading: { ...state.userLoading, [userId]: false },
      }))
    }
  },

  refreshLoadedSkills: async () => {
    const state = get()
    const refreshes: Promise<void>[] = []
    if (state.catalogLoaded) refreshes.push(state.loadCatalogSkills(true))
    for (const userId of Object.keys(state.userSkillsByUser)) {
      refreshes.push(state.loadUserSkills(userId, true))
    }
    await Promise.all(refreshes)
  },

  getUserSkills: (userId) => get().userSkillsByUser[userId] ?? EMPTY_SKILLS,
}))
