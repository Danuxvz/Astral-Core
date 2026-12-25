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
  /** Values calculated from base stats and permanent modifiers only. */
  baseMaxHp: number
  baseMaxEp: number
  baseDf: number
  baseDm: number
  baseImpr: number
  baseMov: number
  baseAtk: number
  baseDmg: number
  baseEquip: number
  currentHp: number
  currentEp: number
}

export function useComputedSecondaryStats(): ComputedSecondaryStats | null {
  const data = useCharacterStore((s) => s.data)
  if (!data) return null

  const primary = data.stats
  const secondary = data.secondaryStats
  const modifiers = data.statModifiers

  // Temporary modifiers can adjust a primary die, but never outside d6–d12.
  const clampPrimaryDie = (value: number) => Math.min(12, Math.max(6, value))
  const effectiveMig = clampPrimaryDie(primary.mig_dice + primary.mig_temp)
  const effectiveDex = clampPrimaryDie(primary.dex_dice + primary.dex_temp)
  const effectiveInt = clampPrimaryDie(primary.int_dice + primary.int_temp)
  const effectiveStl = clampPrimaryDie(primary.stl_dice + primary.stl_temp)

  const getMod = (stat: string) =>
    modifiers
      .filter((m) => m.stat === stat && m.type === 'flat')
      .reduce((sum, m) => sum + m.value, 0)

  // Base values deliberately exclude temporary primary-stat changes for HP/EP.
  // Those resources are adjusted only by their own secondary temporary values.
  const baseMaxHp = 3 * primary.mig_dice + getMod('hp')
  const baseMaxEp = primary.wlp_dice + getMod('ep')
  const maxHp = baseMaxHp + secondary.hp_temp
  // EP follows HP: WLP's temporary modifier changes the primary die only,
  // not the derived resource maximum.
  const maxEp = baseMaxEp + secondary.ep_temp

  const baseDf = primary.dex_dice + getMod('df')
  const baseDm = primary.int_dice + getMod('dm')
  const baseImpr = Math.max(0, Math.floor((primary.stl_dice - 6) / 2)) + getMod('impr')
  const baseMov = Math.floor((primary.mig_dice + primary.dex_dice) / 2) + getMod('mov')
  const baseAtk = getMod('atk')
  const baseDmg = getMod('dmg')
  const baseEquip = (secondary.equip ?? 2) + getMod('equip')

  const df = effectiveDex + getMod('df') + secondary.df_temp
  const dm = effectiveInt + getMod('dm') + secondary.dm_temp
  const impr = Math.max(0, Math.floor((effectiveStl - 6) / 2)) + getMod('impr') + secondary.impr_temp
  const mov = Math.floor((effectiveMig + effectiveDex) / 2) + getMod('mov') + secondary.mov_temp
  const atk = baseAtk + secondary.atk_temp
  const dmg = baseDmg + secondary.dmg_temp
  const equip = baseEquip + secondary.equip_temp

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
    baseMaxHp,
    baseMaxEp,
    baseDf,
    baseDm,
    baseImpr,
    baseMov,
    baseAtk,
    baseDmg,
    baseEquip,
    currentHp: secondary.current_hp,
    currentEp: secondary.current_ep,
  }
}
