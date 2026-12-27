import { useCharacterStore } from './CharacterStore'
import { getCharacterSlotStats } from './CharacterSlotStats'

export interface ComputedSecondaryStats {
  migDice: number
  dexDice: number
  wlpDice: number
  intDice: number
  stlDice: number
  maxHp: number
  maxEp: number
  df: number
  dm: number
  impr: number
  mov: number
  atk: number
  dmg: number
  equip: number
  jobs: number
  cg: number
  sp: number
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
  const data = useCharacterStore((state) => state.data)
  if (!data) return null

  const primary = data.stats
  const secondary = data.secondaryStats
  const modifiers = data.statModifiers
  const clampPrimaryDie = (value: number) => Math.min(12, Math.max(6, value))
  const getMod = (stat: string) => modifiers
    .filter((modifier) => modifier.stat === stat && modifier.type === 'flat')
    .reduce((sum, modifier) => sum + modifier.value, 0)

  const baseMig = clampPrimaryDie(primary.mig_dice + getMod('mig'))
  const baseDex = clampPrimaryDie(primary.dex_dice + getMod('dex'))
  const baseWlp = clampPrimaryDie(primary.wlp_dice + getMod('wlp'))
  const baseInt = clampPrimaryDie(primary.int_dice + getMod('int'))
  const baseStl = clampPrimaryDie(primary.stl_dice + getMod('stl'))
  const effectiveMig = clampPrimaryDie(baseMig + primary.mig_temp)
  const effectiveDex = clampPrimaryDie(baseDex + primary.dex_temp)
  const effectiveInt = clampPrimaryDie(baseInt + primary.int_temp)
  const effectiveStl = clampPrimaryDie(baseStl + primary.stl_temp)

  const baseMaxHp = 3 * baseMig + getMod('hp')
  const baseMaxEp = baseWlp + getMod('ep')
  const maxHp = baseMaxHp + secondary.hp_temp
  const maxEp = baseMaxEp + secondary.ep_temp
  const baseDf = baseDex + getMod('df')
  const baseDm = baseInt + getMod('dm')
  const baseImpr = Math.max(0, Math.floor((baseStl - 6) / 2)) + getMod('impr')
  const baseMov = Math.floor((baseMig + baseDex) / 2) + getMod('mov')
  const baseAtk = getMod('atk')
  const baseDmg = getMod('dmg')
  const baseEquip = (secondary.equip ?? 2) + getMod('equip')

  return {
    migDice: effectiveMig,
    dexDice: effectiveDex,
    wlpDice: clampPrimaryDie(baseWlp + primary.wlp_temp),
    intDice: effectiveInt,
    stlDice: effectiveStl,
    maxHp,
    maxEp,
    df: effectiveDex + getMod('df') + secondary.df_temp,
    dm: effectiveInt + getMod('dm') + secondary.dm_temp,
    impr: Math.max(0, Math.floor((effectiveStl - 6) / 2)) + getMod('impr') + secondary.impr_temp,
    mov: Math.floor((effectiveMig + effectiveDex) / 2) + getMod('mov') + secondary.mov_temp,
    atk: baseAtk + secondary.atk_temp,
    dmg: baseDmg + secondary.dmg_temp,
    equip: baseEquip + secondary.equip_temp,
    jobs: getCharacterSlotStats(data).jobsAvailable,
    cg: Number(secondary.cg ?? 0) + getMod('cg'),
    sp: Number(secondary.sp ?? 0) + getMod('sp'),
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
