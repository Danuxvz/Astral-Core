import type { CharacterStats, CharacterSecondaryStats, StatModifier } from "../types/Types"

export interface ResourceMaximaReconciliation {
  changed: boolean
  patch: Partial<CharacterSecondaryStats>
  maxHp: number
  maxEp: number
}

const finite = (value: unknown, fallback: number): number => {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

const clampDie = (value: number): number => Math.min(12, Math.max(6, value))

/**
 * Reconciles a regular character's stored resource values with the effective
 * permanent stat modifiers. `secondary.hp` and `secondary.ep` are used as the
 * last reconciled permanent maxima; they remain separate from temporary HP/EP.
 *
 * A character who was at their previous maximum stays at full when that
 * maximum increases. A character who had already spent HP/EP keeps the same
 * current amount, unless the new maximum is lower (in which case it is clamped).
 */
export function reconcileCharacterResourceMaxima(
  stats: CharacterStats,
  secondary: CharacterSecondaryStats,
  modifiers: readonly StatModifier[],
): ResourceMaximaReconciliation {
  const flat = (stat: string) => modifiers
    .filter((modifier) => modifier.stat === stat && modifier.type === "flat")
    .reduce((total, modifier) => total + finite(modifier.value, 0), 0)

  const permanentMig = clampDie(finite(stats.mig_dice, 6) + flat("mig"))
  const permanentWlp = clampDie(finite(stats.wlp_dice, 6) + flat("wlp"))
  const nextHpBase = 3 * permanentMig + flat("hp")
  const nextEpBase = permanentWlp + flat("ep")
  const hpTemp = finite(secondary.hp_temp, 0)
  const epTemp = finite(secondary.ep_temp, 0)
  const nextMaxHp = nextHpBase + hpTemp
  const nextMaxEp = nextEpBase + epTemp

  // Existing character rows already contain these fields. On older rows where
  // they are missing, derive the previous maximum from the unmodified dice.
  const previousHpBase = finite(secondary.hp, 3 * clampDie(finite(stats.mig_dice, 6)))
  const previousEpBase = finite(secondary.ep, clampDie(finite(stats.wlp_dice, 6)))
  const previousMaxHp = previousHpBase + hpTemp
  const previousMaxEp = previousEpBase + epTemp
  const currentHp = finite(secondary.current_hp, previousMaxHp)
  const currentEp = finite(secondary.current_ep, previousMaxEp)

  const wasAtPreviousHpMaximum = Math.abs(currentHp - previousMaxHp) < 0.000001
  const wasAtPreviousEpMaximum = Math.abs(currentEp - previousMaxEp) < 0.000001
  const nextCurrentHp = wasAtPreviousHpMaximum ? nextMaxHp : Math.min(currentHp, nextMaxHp)
  const nextCurrentEp = wasAtPreviousEpMaximum ? nextMaxEp : Math.min(currentEp, nextMaxEp)

  const patch: Partial<CharacterSecondaryStats> = {
    hp: nextHpBase,
    ep: nextEpBase,
    current_hp: nextCurrentHp,
    current_ep: nextCurrentEp,
  }
  const changed =
    finite(secondary.hp, Number.NaN) !== nextHpBase ||
    finite(secondary.ep, Number.NaN) !== nextEpBase ||
    finite(secondary.current_hp, Number.NaN) !== nextCurrentHp ||
    finite(secondary.current_ep, Number.NaN) !== nextCurrentEp

  return { changed, patch, maxHp: nextMaxHp, maxEp: nextMaxEp }
}
