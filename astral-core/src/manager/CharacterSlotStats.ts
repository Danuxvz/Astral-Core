import type { CharacterFullData } from "./CharacterStore"

export interface CharacterSlotStats {
  equipmentUsed: number
  equipmentAvailable: number
  jobsUsed: number
  jobsAvailable: number
}

const clampPrimaryDie = (value: number) => Math.min(12, Math.max(6, value))

/**
 * Shared slot calculations for the sheet and Stats screen. Job modifiers are
 * deliberately read from stat_modifiers so perks and skills can grant slots
 * without adding special-case logic to the Character Manager.
 */
export function getCharacterSlotStats(data: CharacterFullData): CharacterSlotStats {
  const flatModifier = (stat: string) => data.statModifiers
    .filter((modifier) => modifier.stat === stat && modifier.type === "flat")
    .reduce((sum, modifier) => sum + modifier.value, 0)

  const intTotal = clampPrimaryDie(data.stats.int_dice + data.stats.int_temp + flatModifier("int"))
  const wlpTotal = clampPrimaryDie(data.stats.wlp_dice + data.stats.wlp_temp + flatModifier("wlp"))
  const baseJobsAvailable = Math.floor((intTotal + wlpTotal) / 6) || 1
  const jobModifier = data.statModifiers
    .filter((modifier) => modifier.stat === "jobs")
    .reduce((sum, modifier) => sum + modifier.value, 0)

  return {
    equipmentUsed: data.items.filter((item) => item.equipped).length,
    equipmentAvailable: Math.max(0, Math.ceil(
      Number(data.secondaryStats.equip ?? 2) + flatModifier("equip") + Number(data.secondaryStats.equip_temp ?? 0),
    )),
    jobsUsed: data.jobs.filter((job) => Boolean(job.job_id || job.title.trim())).length,
    jobsAvailable: Math.max(1, Math.ceil(baseJobsAvailable + jobModifier)),
  }
}
