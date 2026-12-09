import { create } from "zustand"
import { fetchTags } from "../../services/TagService"
import type { Tag } from "../../types/Types"

interface TagStore {
  tagsBySlug: Record<string, Tag>
  loaded: boolean
  isLoading: boolean
  error: string | null

  loadTags: (force?: boolean) => Promise<void>
  get: (slug: string) => Tag | undefined
}

export const useTagStore = create<TagStore>((set, get) => ({
  tagsBySlug: {},
  loaded: false,
  isLoading: false,
  error: null,

  loadTags: async (force = false) => {
    if (get().isLoading) return
    if (get().loaded && !force) return

    set({ isLoading: true, error: null })
    try {
      const tags = await fetchTags(force)
      const map: Record<string, Tag> = {}
      for (const t of tags) map[t.slug] = t
      set({ tagsBySlug: map, loaded: true, isLoading: false })
    } catch (err) {
      set({ error: String(err), isLoading: false })
    }
  },

  get: (slug) => get().tagsBySlug[slug],
}))