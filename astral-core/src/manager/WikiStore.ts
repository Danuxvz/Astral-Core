import { create } from 'zustand'
import { db } from '../db/Dexie'
import { supabase } from '../db/Supabase'
import type { Module, Skill, Perk, Item, Job, LocalContent } from '../types/Types'

type WikiCollection = 'modules' | 'skills' | 'perks' | 'items' | 'jobs'

interface WikiStore {
  // Cache
  modules: LocalContent<Module>[]
  skills: LocalContent<Skill>[]
  perks: LocalContent<Perk>[]
  items: LocalContent<Item>[]
  jobs: LocalContent<Job>[]
  isLoading: boolean

  // Actions
  fetchCollection: (collection: WikiCollection, search?: string, limit?: number) => Promise<void>
  fetchSingle: (collection: WikiCollection, id: string) => Promise<any>
}

export const useWikiStore = create<WikiStore>((set) => ({
  modules: [],
  skills: [],
  perks: [],
  items: [],
  jobs: [],
  isLoading: false,

  fetchCollection: async (collection, search, limit = 50) => {
    set({ isLoading: true })
    try {
      let query = supabase.from(collection).select('*').limit(limit)
      if (search) query = query.ilike('name', `%${search}%`)

      const { data, error } = await query
      if (error) throw error

      // Cache locally
      const table = (db as any)[collection]
      if (data) {
        const items = data.map((item: any) => ({ ...item, sync_status: 'synced' as const }))
        await table.bulkPut(items)
        set({ [collection]: items } as any)
      }
    } catch (err) {
      console.error(`Failed to fetch ${collection}`, err)
    } finally {
      set({ isLoading: false })
    }
  },

  fetchSingle: async (collection, id) => {
    // Try local first
    const table = (db as any)[collection]
    const item = await table.get(id)
    if (item) return item

    const { data, error } = await supabase.from(collection).select('*').eq('id', id).single()
    if (error) throw error
    if (data) {
      await table.put({ ...data, sync_status: 'synced' as const })
      return data
    }
    return null
  },
}))