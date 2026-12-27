import Dexie, { type Table } from "dexie"
import type {
  Character,
  CharacterGroup,
  CharacterSkill,
  CharacterSkillModule,
  CharacterSkillRestriction,
  CharacterPerkModule,
  CharacterModule,
  CharacterConstellationProgress,
  CharacterUnlockedCore,
  CharacterItem,
  CharacterInventoryUiState,
  CharacterJob,
  CharacterPerk,
  CharacterArchetype,
  CharacterStats,
  CharacterSecondaryStats,
  StatModifier,
  Module,
  Skill,
  SkillRestrictionDef,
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
  AstralCore,
  DraftRecord,
} from "../types/Types"

export class AstralDB extends Dexie {
  characters!: Table<LocalContent<Character>>
  character_groups!: Table<LocalContent<CharacterGroup>>
  character_stats!: Table<LocalContent<CharacterStats>>
  character_secondary_stats!: Table<LocalContent<CharacterSecondaryStats>>

  character_skills!: Table<LocalContent<CharacterSkill>>
  character_skill_modules!: Table<LocalContent<CharacterSkillModule>>
  character_skill_restrictions!: Table<LocalContent<CharacterSkillRestriction>>

  character_perk_modules!: Table<LocalContent<CharacterPerkModule>>
  character_modules!: Table<LocalContent<CharacterModule>>
  character_constellation_progress!: Table<LocalContent<CharacterConstellationProgress>>
  character_unlocked_cores!: Table<LocalContent<CharacterUnlockedCore>>
  character_items!: Table<LocalContent<CharacterItem>>
  character_inventory_ui_states!: Table<CharacterInventoryUiState>
  character_jobs!: Table<LocalContent<CharacterJob>>
  character_perks!: Table<LocalContent<CharacterPerk>>
  character_archetypes!: Table<LocalContent<CharacterArchetype>>

  stat_modifiers!: Table<LocalContent<StatModifier>>

  modules!: Table<LocalContent<Module>>
  skills!: Table<LocalContent<Skill>>
  perks!: Table<LocalContent<Perk>>
  items!: Table<LocalContent<Item>>
  jobs!: Table<LocalContent<Job>>

  skill_modules!: Table<LocalContent<SkillModule>>
  skill_restrictions!: Table<LocalContent<SkillRestriction>>
  skill_restriction_defs!: Table<SkillRestrictionDef, string>

  content_votes!: Table<ContentVote>
  content_bookmarks!: Table<ContentBookmark>
  content_reports!: Table<ContentReport>

  catalogs!: Table<Catalog>
  catalog_entries!: Table<any>
  astral_cores!: Table<AstralCore, string>

  tag!: Table<Tag, string>
  wiki_pages!: Table<WikiPage, string>

  sync_queue!: Table<SyncQueueItem>
  drafts!: Table<DraftRecord, string>

  constructor() {
    super("AstralCoreDB")

    // Version 9 preserves the complete version-8 schema and adds local-only
    // inventory disclosure preferences. Character item customizations and
    // ordering remain in character_items and sync through the existing pipeline.
    this.version(9).stores({
      characters: "id, user_id, group_id, roster_order, *alignments, updated_at",
      character_groups: "id, user_id, sort_order, updated_at",
      character_stats: "character_id, updated_at",
      character_secondary_stats: "character_id, updated_at",
      character_skills: "id, character_id, base_skill_id, sort_order, updated_at",
      character_skill_modules: "id, character_skill_id, module_id, position, updated_at",
      character_skill_restrictions: "id, character_skill_id, restriction_id, updated_at",
      character_perk_modules: "id, character_id, character_perk_id, module_id, character_module_id, position, updated_at",
      character_modules: "id, character_id, module_id, updated_at",
      character_constellation_progress: "id, character_id, catalog_id, [character_id+catalog_id], updated_at",
      character_unlocked_cores: "id, character_id, astral_core_id, catalog_id, [character_id+astral_core_id], updated_at",
      character_items: "id, character_id, item_id, updated_at",
      character_inventory_ui_states: "[character_id+character_item_id], character_id, character_item_id, details_open",
      character_jobs: "id, character_id, job_id, updated_at",
      character_perks: "id, character_id, perk_id, updated_at",
      character_archetypes: "id, character_id, archetype_id, updated_at",
      stat_modifiers: "id, character_id, source_id, stat, updated_at",
      modules: "id, updated_at",
      skills: "id, updated_at",
      perks: "id, updated_at",
      items: "id, updated_at",
      jobs: "id, updated_at",
      skill_modules: "id, skill_id, module_id, updated_at",
      skill_restrictions: "skill_id, restriction_id, updated_at",
      skill_restriction_defs: "id, sort_order, updated_at",
      content_votes: "id, entity_type, entity_id",
      content_bookmarks: "id, entity_type, entity_id",
      content_reports: "id, entity_type, entity_id",
      catalogs: "id, *alignments, updated_at",
      catalog_entries: "id, catalog_id, updated_at",
      astral_cores: "id, catalog_id, updated_at",
      tag: "id, slug, category",
      wiki_pages: "slug, id",
      sync_queue: "id, table, entity_id, action, [table+entity_id+action], created_at",
      drafts: "id, type, user_id, [type+user_id], updated_at",
    })
  }
}

export const db = new AstralDB()
