export type StatKey = "mig" | "dex" | "wlp" | "int" | "stl" | "hp" | "ep" | "df" | "dm" | "impr" | "mov" | "atk" | "dmg" | "equip" | "cg" | "sp" | "jobs"

export interface StatBlock {
  mig_dice: number
  mig_temp: number
  dex_dice: number
  dex_temp: number
  wlp_dice: number
  wlp_temp: number
  int_dice: number
  int_temp: number
  stl_dice: number
  stl_temp: number
}

export interface SecondaryStatBlock {
  hp: number
  hp_temp: number
  current_hp: number
  ep: number
  ep_temp: number
  current_ep: number
  df: number
  df_temp: number
  dm: number
  dm_temp: number
  impr: number
  impr_temp: number
  mov: number
  mov_temp: number
  atk: number
  atk_temp: number
  dmg: number
  dmg_temp: number
  equip: number
  equip_temp: number
  jobs_temp: number
  /** Core Growth currency available to spend in the Laboratory. */
  cg: number
  /** Skill Points reserved for future skill purchases. */
  sp: number
}

export interface CharacterStats extends StatBlock {
  character_id: string
}

export interface CharacterSecondaryStats extends SecondaryStatBlock {
  character_id: string
}

export interface StatModifier {
  id: string
  character_id: string
  source_type: "module" | "item" | "perk" | "archtype" | "skill" | "stat_tree" | "stat_progression" | "stat_tree_root"
  source_id: string
  /** Owning constellation for graph upgrades, retained if the Studio graph changes. */
  catalog_id?: string | null
  /** Stable logical identity for idempotent cross-device stat-progression upserts. */
  identity_key?: string | null
  stat: StatKey
  value: number
  type: "flat" | "temp"
}
