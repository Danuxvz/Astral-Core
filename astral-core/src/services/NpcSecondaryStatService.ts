import { supabase } from "../db/Supabase"
import type { PublishedCharacterSummary } from "./CharacterPublishingService"

export interface NpcSecondaryStatValue {
  id: string
  label: string
  value: string
  position: number
  inherited: boolean
}

export interface NpcSecondaryDisplay {
  secondary: Array<{ id: string; label: string; value: string; position: number; inherited: boolean }>
  resources: {
    hpCurrent: number
    hpMaximum: number | null
    epCurrent: number
    epMaximum: number | null
  }
}

/** Reads the raw NPC stat expressions, preserving values such as "HR+5". */
export async function fetchNpcSecondaryStatValues(characterId: string): Promise<NpcSecondaryStatValue[]> {
  const { data, error } = await ((supabase as any).from("npc_secondary_stats") as any)
    .select("id, label, value, value_text, position, inherited")
    .eq("character_id", characterId)
    .order("position", { ascending: true })

  if (error) throw error
  return (data ?? []).map((row: any, index: number) => ({
    id: String(row.id ?? `${characterId}:secondary:${index}`),
    label: String(row.label ?? ""),
    value: String(row.value_text ?? row.value ?? ""),
    position: Number(row.position ?? index),
    inherited: Boolean(row.inherited),
  }))
}

/** Writes raw expressions and their inheritance flags alongside legacy numeric values. */
export async function saveNpcSecondaryStatValues(characterId: string, values: NpcSecondaryStatValue[]): Promise<void> {
  const table = (supabase as any).from("npc_secondary_stats") as any
  const updates = await Promise.all(values.map((entry) => table
    .update({ value_text: String(entry.value ?? ""), inherited: Boolean(entry.inherited) })
    .eq("character_id", characterId)
    .eq("label", entry.label.trim())))
  const failed = updates.find((result: any) => result.error)
  if (failed?.error) throw failed.error
}

/** Convert literal numbers for legacy calculations; expressions remain stored as text. */
export function npcSecondaryNumericValue(value: string, fallback: number): number {
  return parseLiteralNumber(value) ?? fallback
}

function parseLiteralNumber(value: unknown): number | null {
  const text = String(value ?? "").trim()
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) return null
  const parsed = Number(text)
  return Number.isFinite(parsed) ? parsed : null
}


/** Attach the raw NPC expressions to catalog summaries in one query. */
export async function applyNpcSecondaryStatTextToSummaries(summaries: PublishedCharacterSummary[]): Promise<PublishedCharacterSummary[]> {
  const npcIds = summaries.filter((summary) => summary.character_kind === "npc").map((summary) => summary.id)
  if (!npcIds.length) return summaries

  const { data, error } = await (supabase as any).from("npc_secondary_stats")
    .select("id, character_id, label, value, value_text, position, inherited")
    .in("character_id", npcIds)
    .order("position", { ascending: true })
  if (error) throw error

  const grouped = new Map<string, NpcSecondaryStatValue[]>()
  for (const [index, row] of (data ?? []).entries()) {
    const characterId = String(row.character_id)
    const rows = grouped.get(characterId) ?? []
    rows.push({
      id: String(row.id ?? `${characterId}:secondary:${index}`),
      label: String(row.label ?? ""),
      value: String(row.value_text ?? row.value ?? ""),
      position: Number(row.position ?? index),
      inherited: Boolean(row.inherited),
    })
    grouped.set(characterId, rows)
  }

  return summaries.map((summary) => {
    if (summary.character_kind !== "npc") return summary
    const values = grouped.get(summary.id) ?? []
    const display = buildNpcSecondaryDisplay(summary, values)
    const hpMaximum = display.resources.hpMaximum ?? 0
    const epMaximum = display.resources.epMaximum ?? 0
    return {
      ...summary,
      secondary: display.secondary.map((stat) => ({ ...stat, value: stat.value as unknown as number })),
      resources: {
        hpCurrent: hpMaximum, hpMaximum,
        epCurrent: epMaximum, epMaximum,
      },
    }
  })
}

/**
 * Build the NPC summary values from the original text fields. Numeric HP/EP
 * values continue to get resource bars; formula values (for example HR+5)
 * remain visible as text and do not show a misleading numeric bar.
 */
export function buildNpcSecondaryDisplay(
  summary: Pick<PublishedCharacterSummary, "secondary" | "resources">,
  values: NpcSecondaryStatValue[],
): NpcSecondaryDisplay {
  const byLabel = new Map(values.map((entry) => [entry.label.trim().toUpperCase(), entry]))
  const secondary = summary.secondary
    .map((stat) => {
      const custom = byLabel.get(stat.label.trim().toUpperCase())
      return {
        id: stat.id,
        label: stat.label,
        value: custom?.value ?? String(stat.value),
        position: stat.position,
        inherited: custom?.inherited ?? Boolean(stat.inherited),
      }
    })
    .filter((stat) => stat.value.trim().length > 0)

  const resolveResource = (label: "HP" | "EP", fallback: number): number | null => {
    const raw = byLabel.get(label)
    if (raw !== undefined) return raw.inherited ? null : parseLiteralNumber(raw.value)
    return Number.isFinite(fallback) && fallback > 0 ? fallback : null
  }
  const hpMaximum = resolveResource("HP", summary.resources.hpMaximum)
  const epMaximum = resolveResource("EP", summary.resources.epMaximum)

  return {
    secondary,
    resources: {
      hpCurrent: hpMaximum ?? 0,
      hpMaximum,
      epCurrent: epMaximum ?? 0,
      epMaximum,
    },
  }
}
