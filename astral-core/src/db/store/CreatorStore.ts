import { create } from "zustand"
import type { Session } from "@supabase/supabase-js"
import {
  fetchContentCounts,
  getCreatorIdentity,
  isAdminSession,
} from "../../services/CreatorService"
import type { DraftContentType } from "../../types/Types"

type Counts = Record<DraftContentType, number> | null

interface CreatorStore {
  counts: Counts
  isAuthenticated: boolean
  isAdmin: boolean
  isLoading: boolean
  error: string | null

  loadUserState: (session: Session | null, adminMode?: boolean) => Promise<void>
  reset: () => void
}

const EMPTY: Pick<
  CreatorStore,
  "counts" | "isAuthenticated" | "isAdmin" | "isLoading" | "error"
> = {
  counts: null,
  isAuthenticated: false,
  isAdmin: false,
  isLoading: false,
  error: null,
}

export const useCreatorStore = create<CreatorStore>((set) => ({
  ...EMPTY,

  loadUserState: async (session, adminMode = false) => {
    if (!session) {
      set(EMPTY)
      return
    }

    const isAdmin = isAdminSession(session)
    const identity = getCreatorIdentity(session, adminMode).created_by

    set({ isLoading: true, error: null, isAuthenticated: true, isAdmin })

    try {
      const counts = await fetchContentCounts(identity)
      set({ counts, isLoading: false })
    } catch (err) {
      console.error("Failed to load creator counts", err)
      set({ error: String(err), isLoading: false, counts: null })
    }
  },

  reset: () => set(EMPTY),
}))