import { db } from "../db/Dexie"
import type {
  Character,
  CharacterStats,
  CharacterSecondaryStats,
  LocalContent,
} from "../types/Types"
import { markDirty } from "./syncHelper"

export interface NewCharacterInput {
  name: string
}

/**
 * Creates the character shell in the local database.
 * Primary dice start at d8, with secondary values initialized from DerivedStats formulas.
 * No catalog content is copied or attached at this stage.
 */
export async function createCharacterRecord(
  userId: string,
  input: NewCharacterInput,
): Promise<string> {
  const id = crypto.randomUUID()
  const name = input.name.trim()

  if (!name) {
    throw new Error("A character name is required.")
  }

  const character: LocalContent<Character> = markDirty({
    id,
    created_by: userId,
    name,
    description: "",
    contentType: "character",
    user_id: userId,
    alignments: ["neutral"],
  })

  const stats: LocalContent<CharacterStats> = markDirty({
    character_id: id,
    mig_dice: 8,
    mig_temp: 0,
    dex_dice: 8,
    dex_temp: 0,
    wlp_dice: 8,
    wlp_temp: 0,
    int_dice: 8,
    int_temp: 0,
    stl_dice: 8,
    stl_temp: 0,
  })

  const secondaryStats: LocalContent<CharacterSecondaryStats> = markDirty({
    character_id: id,
    hp: 24,
    hp_temp: 0,
    current_hp: 24,
    ep: 8,
    ep_temp: 0,
    current_ep: 8,
    df: 8,
    df_temp: 0,
    dm: 8,
    dm_temp: 0,
    impr: 1,
    impr_temp: 0,
    mov: 8,
    mov_temp: 0,
    atk: 0,
    atk_temp: 0,
    dmg: 0,
    dmg_temp: 0,
    equip: 0,
    equip_temp: 0,
  })

  await db.transaction(
    "rw",
    db.characters,
    db.character_stats,
    db.character_secondary_stats,
    async () => {
      await db.characters.add(character)
      await db.character_stats.add(stats)
      await db.character_secondary_stats.add(secondaryStats)
    },
  )

  return id
}
