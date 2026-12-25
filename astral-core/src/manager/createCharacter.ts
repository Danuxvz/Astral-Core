import { db } from "../db/Dexie"
import type {
  Character,
  CharacterStats,
  CharacterSecondaryStats,
  CharacterModule,
  LocalContent,
} from "../types/Types"
import { getInitialAstralCoreFields } from "./initialAstralCore"
import { markDirty } from "./syncHelper"
import { ensureCharacterStatTreeRootRewards } from "../services/CharacterStatTreeService"

export interface NewCharacterInput {
  name: string
  initialAstralCoreId: string
}

/** Creates the character and grants its chosen Astral Core's creation modules. */
export async function createCharacterRecord(
  userId: string,
  input: NewCharacterInput,
): Promise<string> {
  const id = crypto.randomUUID()
  const name = input.name.trim()

  if (!name) throw new Error("A character name is required.")
  if (!input.initialAstralCoreId) throw new Error("Choose an initial Astral Core before creating the character.")

  const { initial_astral_core_id, alignment_catalog_id, alignment_position, assignment } =
    await getInitialAstralCoreFields(input.initialAstralCoreId)

  const character: LocalContent<Character> = markDirty({
    id,
    created_by: userId,
    name,
    description: "",
    contentType: "character",
    user_id: userId,
    alignments: ["neutral"],
    status: "hidden",
    group_id: null,
    roster_order: Date.now(),
    initial_astral_core_id,
    alignment_catalog_id,
    alignment_position,
  })

  const stats: LocalContent<CharacterStats> = markDirty({
    character_id: id,
    mig_dice: 8, mig_temp: 0,
    dex_dice: 8, dex_temp: 0,
    wlp_dice: 8, wlp_temp: 0,
    int_dice: 8, int_temp: 0,
    stl_dice: 8, stl_temp: 0,
  })

  const secondaryStats: LocalContent<CharacterSecondaryStats> = markDirty({
    character_id: id,
    hp: 24, hp_temp: 0, current_hp: 24,
    ep: 8, ep_temp: 0, current_ep: 8,
    df: 8, df_temp: 0,
    dm: 8, dm_temp: 0,
    impr: 1, impr_temp: 0,
    mov: 8, mov_temp: 0,
    atk: 0, atk_temp: 0,
    dmg: 0, dmg_temp: 0,
    equip: 2, equip_temp: 0,
    cg: 0,
    sp: 0,
  })

  const creationModules: LocalContent<CharacterModule>[] = assignment.creationModuleIds.map((moduleId) => markDirty({
    id: crypto.randomUUID(),
    character_id: id,
    module_id: moduleId,
    source: "catalog" as const,
    source_id: assignment.catalog.id,
    catalog_id: assignment.catalog.id,
    purchase_cost: 0,
    is_purchase: false,
  }))

  await db.transaction(
    "rw",
    db.characters,
    db.character_stats,
    db.character_secondary_stats,
    db.character_modules,
    async () => {
      await db.characters.add(character)
      await db.character_stats.add(stats)
      await db.character_secondary_stats.add(secondaryStats)
      if (creationModules.length) await db.character_modules.bulkAdd(creationModules)
    },
  )

  await ensureCharacterStatTreeRootRewards(id)
  return id
}
