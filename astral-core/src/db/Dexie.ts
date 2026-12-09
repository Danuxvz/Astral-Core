import Dexie, { type Table } from "dexie"
import type {
  Character,
  CharacterSkill,
  CharacterSkillModule,
  CharacterSkillRestriction,
  CharacterModule,
  CharacterItem,
  CharacterJob,
  CharacterPerk,
  CharacterArchetype,
  CharacterStats,
  CharacterSecondaryStats,
  StatModifier,
  Module,
  Skill,
  Perk,
  Item,
  Job,
  SkillModule,
  SkillRestriction,
  ContentVote,
  ContentBookmark,
  ContentReport,
  LocalContent,
  SyncQueueItem,
  Catalog,
  Tag,
  WikiPage,
} from "../types/Types"

/* ============================
   DATABASE
============================ */
export class AstralDB extends Dexie {
  // =========================
  // CHARACTER CORE
  // =========================
  characters!: Table<LocalContent<Character>>
  character_stats!: Table<LocalContent<CharacterStats>>
  character_secondary_stats!: Table<LocalContent<CharacterSecondaryStats>>

  // =========================
  // CHARACTER INSTANCES
  // =========================
  character_skills!: Table<LocalContent<CharacterSkill>>
  character_skill_modules!: Table<LocalContent<CharacterSkillModule>>
  character_skill_restrictions!: Table<LocalContent<CharacterSkillRestriction>>

  character_modules!: Table<LocalContent<CharacterModule>>
  character_items!: Table<LocalContent<CharacterItem>>
  character_jobs!: Table<LocalContent<CharacterJob>>
  character_perks!: Table<LocalContent<CharacterPerk>>
  character_archetypes!: Table<LocalContent<CharacterArchetype>>

  stat_modifiers!: Table<LocalContent<StatModifier>>

  // =========================
  // GLOBAL CONTENT (USER-CREATED + SYNCED)
  // =========================
  modules!: Table<LocalContent<Module>>
  skills!: Table<LocalContent<Skill>>
  perks!: Table<LocalContent<Perk>>
  items!: Table<LocalContent<Item>>
  jobs!: Table<LocalContent<Job>>

  skill_modules!: Table<LocalContent<SkillModule>>
  skill_restrictions!: Table<LocalContent<SkillRestriction>>

  // =========================
  // SOCIAL
  // =========================
  content_votes!: Table<ContentVote>
  content_bookmarks!: Table<ContentBookmark>
  content_reports!: Table<ContentReport>

  // =========================
  // CATALOG SYSTEM
  // =========================
  catalogs!: Table<Catalog>
  catalog_entries!: Table<any>

  // =========================
  // TAGS & WIKI
  // =========================
  tag!: Table<Tag, string>
  wiki_pages!: Table<WikiPage, string>

  // =========================
  // SYNC
  // =========================
  sync_queue!: Table<SyncQueueItem>

  constructor() {
    super("AstralCoreDB")

    this.version(1).stores({
      /* =========================
         CHARACTER CORE
      ========================= */
      characters: "id, user_id, *alignments, updated_at",
      character_stats: "character_id, updated_at",
      character_secondary_stats: "character_id, updated_at",

      /* =========================
         CHARACTER INSTANCES
      ========================= */
      character_skills: "id, character_id, base_skill_id, updated_at",
      character_skill_modules:
        "id, character_skill_id, module_id, position, updated_at",
      character_skill_restrictions:
        "id, character_skill_id, restriction_id, updated_at",

      character_modules: "id, character_id, module_id, updated_at",
      character_items: "id, character_id, item_id, updated_at",
      character_jobs: "id, character_id, job_id, updated_at",
      character_perks: "id, character_id, perk_id, updated_at",
      character_archetypes: "id, character_id, archetype_id, updated_at",

      stat_modifiers: "id, character_id, source_id, stat, updated_at",

      /* =========================
         GLOBAL CONTENT
      ========================= */
      modules: "id, updated_at",
      skills: "id, updated_at",
      perks: "id, updated_at",
      items: "id, updated_at",
      jobs: "id, updated_at",

      skill_modules: "id, skill_id, module_id, updated_at",
      skill_restrictions: "skill_id, restriction_id, updated_at",

      /* =========================
         SOCIAL
      ========================= */
      content_votes: "id, entity_type, entity_id",
      content_bookmarks: "id, entity_type, entity_id",
      content_reports: "id, entity_type, entity_id",

      /* =========================
         CATALOG
      ========================= */
      catalogs: "id, *alignments, updated_at",
      catalog_entries: "id, catalog_id, updated_at",

      /* =========================
         TAGS & WIKI
      ========================= */
      tag: "id, slug, category",
      wiki_pages: "slug, id",

      /* =========================
         SYNC
      ========================= */
      sync_queue: "id, table, entity_id, action, created_at",
    })
  }
}

export const db = new AstralDB()