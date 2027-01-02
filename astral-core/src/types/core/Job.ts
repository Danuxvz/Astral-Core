import type { BaseContent } from "./Content"

/** The six established job effects. The Studio also allows fully custom text. */
export const JOB_EFFECT_PRESETS = [
  "Tras tirar tus stats, puedes reemplazar una de ellas por un 5.",
  "Tus tiradas pares por debajo de 6 se consideran críticos.",
  "Ganas un +3 a las secundarias de tu oficio.",
  "En cualquier momento durante el combate, puedes gastar +1 PE para usar una secundaria relacionada con tu oficio como una acción gratuita.",
  "Al fallar una tirada enfrentada de tu oficio, puedes gastar 2 PE para convertir el fallo en un acierto.",
  "Ignoras cualquier desventaja circunstancial que afecte tus tiradas del oficio.",
] as const

export interface Job extends BaseContent {
  effects: string
  /** Extra effect granted when the character has the Expert version of this job. */
  expert_effect?: string | null
  expert: boolean
  catalog_id?: string | null
  /** Reputation required to claim the job without paying RP. */
  rp_merit?: number
  /** RP paid to buy the job. */
  rp_cost?: number
}

export interface JobDraftPayload {
  jobId: string
  name: string
  description: string
  effects: string
  expertEffect?: string
  expert: boolean
  catalogId: string | null
  rpMerit?: number
  rpCost?: number
  isPublished: boolean
}
