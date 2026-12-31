import { create } from 'zustand'
import { db } from '../db/Dexie'
import type {
  Character,
  CharacterStats,
  CharacterSecondaryStats,
  CharacterSkill,
  CharacterSkillModule,
  CharacterSkillRestriction,
  CharacterModule,
  CharacterItem,
  CharacterJob,
  CharacterPerk,
  CharacterArchetype,
  StatModifier,
  LocalContent,
} from '../types/Types'
import { markDirty } from './syncHelper'

async function queueCharacterChildDelete(table: string, id: string): Promise<void> {
  await db.sync_queue.add({
    id: crypto.randomUUID(),
    table,
    entity_id: id,
    action: 'delete',
    created_at: new Date().toISOString(),
  })
}

/* ------------------------------------------------
   Types for the entire character’s loaded data
------------------------------------------------ */
export interface CharacterFullData {
  character: LocalContent<Character>
  stats: LocalContent<CharacterStats>
  secondaryStats: LocalContent<CharacterSecondaryStats>
  skills: LocalContent<CharacterSkill>[]
  skillModules: LocalContent<CharacterSkillModule>[]
  skillRestrictions: LocalContent<CharacterSkillRestriction>[]
  modules: LocalContent<CharacterModule>[]
  items: LocalContent<CharacterItem>[]
  jobs: LocalContent<CharacterJob>[]
  perks: LocalContent<CharacterPerk>[]
  archetypes: LocalContent<CharacterArchetype>[]
  statModifiers: LocalContent<StatModifier>[]
}

interface CharacterStore {
  // State
  data: CharacterFullData | null
  isLoading: boolean
  error: string | null

  // Actions – core
  loadCharacter: (characterId: string, silent?: boolean) => Promise<void>
  clearCharacter: () => void

  // Actions – character meta
  updateCharacter: (partial: Partial<Character>) => Promise<void>

  // Actions – stats
  updatePrimaryStats: (partial: Partial<CharacterStats>) => Promise<void>
  updateSecondaryStats: (partial: Partial<CharacterSecondaryStats>) => Promise<void>

  // Actions – skills (add, remove, update)
  addSkill: (skill: Omit<CharacterSkill, 'id' | 'created_at'>) => Promise<string>
  removeSkill: (skillId: string) => Promise<void>
  updateSkill: (skillId: string, partial: Partial<CharacterSkill>) => Promise<void>
  reorderSkillList: (orderedKeys: string[], skillOrders: Array<{ skillId: string; sortOrder: number }>, draftOrders: Array<{ draftId: string; sortOrder: number }>) => Promise<void>

  // Actions – skill modules
  addSkillModule: (mod: Omit<CharacterSkillModule, 'id'>) => Promise<string>
  removeSkillModule: (modId: string) => Promise<void>
  updateSkillModule: (modId: string, partial: Partial<CharacterSkillModule>) => Promise<void>

  // Actions – skill restrictions
  addSkillRestriction: (r: Omit<CharacterSkillRestriction, 'id'>) => Promise<string>
  removeSkillRestriction: (rId: string) => Promise<void>

  // Actions – learned modules (character_modules)
  learnModule: (mod: Omit<CharacterModule, 'id'>) => Promise<string>
  unlearnModule: (modId: string) => Promise<void>

  // Actions – jobs
  addJob: (job: Omit<CharacterJob, 'id'>) => Promise<string>
  removeJob: (jobId: string) => Promise<void>
  updateJob: (jobId: string, partial: Partial<CharacterJob>) => Promise<void>

  // Actions – perks
  addPerk: (perk: Omit<CharacterPerk, 'id'>) => Promise<string>
  removePerk: (perkId: string) => Promise<void>
  updatePerk: (perkId: string, partial: Partial<CharacterPerk>) => Promise<void>

  // Actions – items
  addItem: (item: Omit<CharacterItem, 'id'>) => Promise<string>
  removeItem: (itemId: string) => Promise<void>
  updateItem: (itemId: string, partial: Partial<CharacterItem>) => Promise<void>

  // Actions – archetypes
  setArchetype: (archetype: Omit<CharacterArchetype, 'id'>) => Promise<string>
  removeArchetype: (archetypeId: string) => Promise<void>

  // Actions – stat modifiers
  addStatModifier: (mod: Omit<StatModifier, 'id'>) => Promise<string>
  removeStatModifier: (modId: string) => Promise<void>
}

// Keep the last complete local snapshot for each character in memory. When the
// roster selection changes, the previous character can be replaced immediately
// by its cached local copy while Dexie is refreshed in the background.
const characterDataCache = new Map<string, CharacterFullData>()
let characterLoadSequence = 0

export const useCharacterStore = create<CharacterStore>((set, get) => ({
  data: null,
  isLoading: false,
  error: null,

  /* ----------------- loadCharacter ----------------- */
  loadCharacter: async (characterId, silent = false) => {
    const requestSequence = ++characterLoadSequence
    const cachedData = characterDataCache.get(characterId) ?? null
    const currentData = get().data?.character.id === characterId ? get().data : null
    const immediateData = cachedData ?? currentData

    if (immediateData) {
      set({ data: immediateData, isLoading: false, error: null })
    } else {
      set({ data: null, isLoading: !silent, error: null })
    }

    try {
      const [
        character,
        stats,
        secondaryStats,
        skills,
        modules,
        items,
        jobs,
        perks,
        archetypes,
        statModifiers,
      ] = await Promise.all([
        db.characters.get(characterId),
        db.character_stats.get(characterId),
        db.character_secondary_stats.get(characterId),
        db.character_skills.where({ character_id: characterId }).toArray(),
        db.character_modules.where({ character_id: characterId }).toArray(),
        db.character_items.where({ character_id: characterId }).toArray(),
        db.character_jobs.where({ character_id: characterId }).toArray(),
        db.character_perks.where({ character_id: characterId }).toArray(),
        db.character_archetypes.where({ character_id: characterId }).toArray(),
        db.stat_modifiers.where({ character_id: characterId }).toArray(),
      ])

      if (requestSequence !== characterLoadSequence) return
      if (!character || !stats || !secondaryStats) {
        if (immediateData) set({ data: immediateData, isLoading: false, error: null })
        else set({ error: "Character data incomplete", isLoading: false })
        return
      }

      // Query only this character's skill rows through the character_skill_id
      // index. Scanning these tables globally made switching characters slower
      // as the total number of characters and skills grew.
      const skillIds = skills.map((skill) => skill.id)
      const [filteredSkillModules, filteredSkillRestrictions] = skillIds.length
        ? await Promise.all([
            db.character_skill_modules.where("character_skill_id").anyOf(skillIds).toArray(),
            db.character_skill_restrictions.where("character_skill_id").anyOf(skillIds).toArray(),
          ])
        : [[], []]

      if (requestSequence !== characterLoadSequence) return
      const loadedData: CharacterFullData = {
        character,
        stats,
        secondaryStats,
        skills,
        skillModules: filteredSkillModules,
        skillRestrictions: filteredSkillRestrictions,
        modules,
        items,
        jobs,
        perks,
        archetypes,
        statModifiers,
      }
      characterDataCache.set(characterId, loadedData)
      set({ data: loadedData, isLoading: false, error: null })
    } catch (err) {
      if (requestSequence !== characterLoadSequence) return
      console.error("Failed to load character", err)
      if (immediateData) set({ data: immediateData, error: null, isLoading: false })
      else set({ error: "Failed to load character", isLoading: false })
    }
  },

  clearCharacter: () => {
    characterLoadSequence += 1
    set({ data: null, error: null, isLoading: false })
  },

  /* ----------------- character meta ----------------- */
  updateCharacter: async (partial) => {
    const data = get().data
    if (!data) return
    const updated = markDirty({ ...data.character, ...partial })
    await db.characters.put(updated)
    set({ data: { ...data, character: updated } })
  },

  /* ----------------- stats ----------------- */
  updatePrimaryStats: async (partial) => {
    const data = get().data
    if (!data) return
    const updated = markDirty({ ...data.stats, ...partial })
    await db.character_stats.put(updated)
    set({ data: { ...data, stats: updated } })
  },

  updateSecondaryStats: async (partial) => {
    const data = get().data
    if (!data) return
    const updated = markDirty({ ...data.secondaryStats, ...partial })
    await db.character_secondary_stats.put(updated)
    set({ data: { ...data, secondaryStats: updated } })
  },

  /* ----------------- skills ----------------- */
  addSkill: async (skillData) => {
    const data = get().data
    if (!data) return ''
    const id = crypto.randomUUID()
    const newSkill: LocalContent<CharacterSkill> = markDirty({
      ...skillData,
      id,
      created_at: new Date().toISOString(),
    })
    await db.character_skills.put(newSkill)
    set({ data: { ...data, skills: [...data.skills, newSkill] } })
    return id
  },

  removeSkill: async (skillId) => {
    const data = get().data
    if (!data) return
    const moduleRows = data.skillModules.filter((row) => row.character_skill_id === skillId)
    const restrictionRows = data.skillRestrictions.filter((row) => row.character_skill_id === skillId)
    await db.character_skill_modules.where({ character_skill_id: skillId }).delete()
    await db.character_skill_restrictions.where({ character_skill_id: skillId }).delete()
    await db.character_skills.delete(skillId)
    for (const row of moduleRows) await queueCharacterChildDelete('character_skill_modules', row.id)
    for (const row of restrictionRows) await queueCharacterChildDelete('character_skill_restrictions', row.id)
    await queueCharacterChildDelete('character_skills', skillId)
    set({
      data: {
        ...data,
        skills: data.skills.filter((s) => s.id !== skillId),
        skillModules: data.skillModules.filter((m) => m.character_skill_id !== skillId),
        skillRestrictions: data.skillRestrictions.filter((r) => r.character_skill_id !== skillId),
      },
    })
  },

  updateSkill: async (skillId, partial) => {
    const data = get().data
    if (!data) return
    const skills = data.skills.map((s) => (s.id === skillId ? markDirty({ ...s, ...partial }) : s))
    const updated = skills.find((s) => s.id === skillId)
    if (updated) await db.character_skills.put(updated)
    set({ data: { ...data, skills } })
  },

  // Persist the unified skill-card order as one local transaction. Updating the
  // character and each skill concurrently through separate Zustand actions can
  // race: every action reads the same old snapshot and the last set() restores
  // an older skill_order or sort_order. A single transaction + one state update
  // keeps the order stable while the background sync runs.
  reorderSkillList: async (orderedKeys, skillOrders, draftOrders) => {
    const data = get().data
    if (!data) return

    const updatedCharacter = markDirty({ ...data.character, skill_order: [...orderedKeys] })
    const sortBySkillId = new Map(skillOrders.map(({ skillId, sortOrder }) => [skillId, sortOrder]))
    const updatedSkills = data.skills.map((skill) => {
      const sortOrder = sortBySkillId.get(skill.id)
      return sortOrder === undefined ? skill : markDirty({ ...skill, sort_order: sortOrder })
    })
    const changedSkills = updatedSkills.filter((skill, index) => skill !== data.skills[index])
    const now = new Date().toISOString()

    await db.transaction("rw", db.characters, db.character_skills, db.drafts, async () => {
      await db.characters.put(updatedCharacter)
      if (changedSkills.length) await db.character_skills.bulkPut(changedSkills)
      for (const draft of draftOrders) {
        await db.drafts.update(draft.draftId, { sort_order: draft.sortOrder, updated_at: now })
      }
    })

    set({ data: { ...data, character: updatedCharacter, skills: updatedSkills } })
  },

  /* ----------------- skill modules ----------------- */
  addSkillModule: async (modData) => {
    const data = get().data
    if (!data) return ''
    const id = crypto.randomUUID()
    const newMod: LocalContent<CharacterSkillModule> = markDirty({ ...modData, id })
    await db.character_skill_modules.put(newMod)
    set({ data: { ...data, skillModules: [...data.skillModules, newMod] } })
    return id
  },

  removeSkillModule: async (modId) => {
    const data = get().data
    if (!data) return
    await db.character_skill_modules.delete(modId)
    await queueCharacterChildDelete('character_skill_modules', modId)
    set({ data: { ...data, skillModules: data.skillModules.filter((m) => m.id !== modId) } })
  },

  updateSkillModule: async (modId, partial) => {
    const data = get().data
    if (!data) return
    const modules = data.skillModules.map((m) => (m.id === modId ? markDirty({ ...m, ...partial }) : m))
    const updated = modules.find((m) => m.id === modId)
    if (updated) await db.character_skill_modules.put(updated)
    set({ data: { ...data, skillModules: modules } })
  },

  /* ----------------- skill restrictions ----------------- */
  addSkillRestriction: async (restData) => {
    const data = get().data
    if (!data) return ''
    const id = crypto.randomUUID()
    const newRest: LocalContent<CharacterSkillRestriction> = markDirty({ ...restData, id })
    await db.character_skill_restrictions.put(newRest)
    set({
      data: { ...data, skillRestrictions: [...data.skillRestrictions, newRest] },
    })
    return id
  },

  removeSkillRestriction: async (restId) => {
    const data = get().data
    if (!data) return
    await db.character_skill_restrictions.delete(restId)
    await queueCharacterChildDelete('character_skill_restrictions', restId)
    set({
      data: {
        ...data,
        skillRestrictions: data.skillRestrictions.filter((r) => r.id !== restId),
      },
    })
  },

  /* ----------------- learned modules ----------------- */
  learnModule: async (modData) => {
    const data = get().data
    if (!data) return ''
    const id = crypto.randomUUID()
    const newMod: LocalContent<CharacterModule> = markDirty({ ...modData, id })
    await db.character_modules.put(newMod)
    set({ data: { ...data, modules: [...data.modules, newMod] } })
    return id
  },

  unlearnModule: async (modId) => {
    const data = get().data
    if (!data) return
    await db.character_modules.delete(modId)
    set({ data: { ...data, modules: data.modules.filter((m) => m.id !== modId) } })
  },

  /* ----------------- jobs ----------------- */
  addJob: async (jobData) => {
    const data = get().data
    if (!data) return ''
    const id = crypto.randomUUID()
    const newJob: LocalContent<CharacterJob> = markDirty({ ...jobData, id })
    await db.character_jobs.put(newJob)
    set({ data: { ...data, jobs: [...data.jobs, newJob] } })
    return id
  },

  removeJob: async (jobId) => {
    const data = get().data
    if (!data) return
    await db.character_jobs.delete(jobId)
    set({ data: { ...data, jobs: data.jobs.filter((j) => j.id !== jobId) } })
  },

  updateJob: async (jobId, partial) => {
    const data = get().data
    if (!data) return
    const jobs = data.jobs.map((j) => (j.id === jobId ? markDirty({ ...j, ...partial }) : j))
    const updated = jobs.find((j) => j.id === jobId)
    if (updated) await db.character_jobs.put(updated)
    set({ data: { ...data, jobs } })
  },

  /* ----------------- perks ----------------- */
  addPerk: async (perkData) => {
    const data = get().data
    if (!data) return ''
    const id = crypto.randomUUID()
    const newPerk: LocalContent<CharacterPerk> = markDirty({ ...perkData, id })
    await db.character_perks.put(newPerk)
    set({ data: { ...data, perks: [...data.perks, newPerk] } })
    return id
  },

  removePerk: async (perkId) => {
    const data = get().data
    if (!data) return
    await db.character_perks.delete(perkId)
    set({ data: { ...data, perks: data.perks.filter((p) => p.id !== perkId) } })
  },

  updatePerk: async (perkId, partial) => {
    const data = get().data
    if (!data) return
    const perks = data.perks.map((perk) => perk.id === perkId ? markDirty({ ...perk, ...partial }) : perk)
    const updated = perks.find((perk) => perk.id === perkId)
    if (updated) await db.character_perks.put(updated)
    set({ data: { ...data, perks } })
  },

  /* ----------------- items ----------------- */
  addItem: async (itemData) => {
    const data = get().data
    if (!data) return ''
    const id = crypto.randomUUID()
    const newItem: LocalContent<CharacterItem> = markDirty({ ...itemData, id })
    await db.character_items.put(newItem)
    set({ data: { ...data, items: [...data.items, newItem] } })
    return id
  },

  removeItem: async (itemId) => {
    const data = get().data
    if (!data) return
    await db.character_items.delete(itemId)
    set({ data: { ...data, items: data.items.filter((i) => i.id !== itemId) } })
  },

  updateItem: async (itemId, partial) => {
    const data = get().data
    if (!data) return
    const items = data.items.map((i) => (i.id === itemId ? markDirty({ ...i, ...partial }) : i))
    const updated = items.find((i) => i.id === itemId)
    if (updated) await db.character_items.put(updated)
    set({ data: { ...data, items } })
  },

  /* ----------------- archetypes ----------------- */
  setArchetype: async (archetypeData) => {
    const data = get().data
    if (!data) return ''
    // Only one archetype per character (typically), so we remove any existing
    if (data.archetypes.length > 0) {
      await db.character_archetypes.bulkDelete(data.archetypes.map((a) => a.id))
    }
    const id = crypto.randomUUID()
    const newArch: LocalContent<CharacterArchetype> = markDirty({ ...archetypeData, id })
    await db.character_archetypes.put(newArch)
    set({ data: { ...data, archetypes: [newArch] } })
    return id
  },

  removeArchetype: async (archetypeId) => {
    const data = get().data
    if (!data) return
    await db.character_archetypes.delete(archetypeId)
    set({ data: { ...data, archetypes: [] } })
  },

  /* ----------------- stat modifiers ----------------- */
  addStatModifier: async (modData) => {
    const data = get().data
    if (!data) return ''
    const id = crypto.randomUUID()
    const newMod: LocalContent<StatModifier> = markDirty({ ...modData, id })
    await db.stat_modifiers.put(newMod)
    set({ data: { ...data, statModifiers: [...data.statModifiers, newMod] } })
    return id
  },

  removeStatModifier: async (modId) => {
    const data = get().data
    if (!data) return
    await db.stat_modifiers.delete(modId)
    set({
      data: { ...data, statModifiers: data.statModifiers.filter((m) => m.id !== modId) },
    })
  },
}))


useCharacterStore.subscribe((state) => {
  if (state.data) characterDataCache.set(state.data.character.id, state.data)
})
