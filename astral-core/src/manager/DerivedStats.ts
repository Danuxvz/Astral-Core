import { useCharacterStore } from './CharacterStore'

export interface ComputedSecondaryStats {
  maxHp: number
  maxEp: number
  df: number
  dm: number
  impr: number
  mov: number
  atk: number
  dmg: number
  equip: number
  // current HP/EP from the stored values
  currentHp: number
  currentEp: number
}

export function useComputedSecondaryStats(): ComputedSecondaryStats | null {
  const data = useCharacterStore((s) => s.data)
  if (!data) return null

  const primary = data.stats
  const secondary = data.secondaryStats
  // sum all permanent modifiers (type: "flat") for each stat
  const modifiers = data.statModifiers

  const getMod = (stat: string) =>
    modifiers
      .filter((m) => m.stat === stat && m.type === 'flat')
      .reduce((sum, m) => sum + m.value, 0)

  // Base formulas (from your old app)
  const maxHp = 3 * (primary.mig_dice + primary.mig_temp) + getMod('hp') + secondary.hp_temp
  const maxEp = (primary.wlp_dice + primary.wlp_temp) + getMod('ep') + secondary.ep_temp
  const df = (primary.dex_dice + primary.dex_temp) + getMod('df') + secondary.df_temp
  const dm = (primary.int_dice + primary.int_temp) + getMod('dm') + secondary.dm_temp
  const impr = Math.max(0, Math.floor((primary.stl_dice + primary.stl_temp - 6) / 2)) + getMod('impr') + secondary.impr_temp
  const mov = Math.floor((primary.mig_dice + primary.dex_dice + primary.mig_temp + primary.dex_temp) / 2) + getMod('mov') + secondary.mov_temp
  const atk = getMod('atk') + secondary.atk_temp
  const dmg = getMod('dmg') + secondary.dmg_temp
  const equip = (getMod('equip') || 0) + secondary.equip_temp

  return {
    maxHp,
    maxEp,
    df,
    dm,
    impr,
    mov,
    atk,
    dmg,
    equip,
    currentHp: secondary.current_hp,
    currentEp: secondary.current_ep,
  }
}