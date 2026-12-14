import { supabase } from "../db/Supabase"
import { db } from "../db/Dexie"
import type { Job } from "../types/Types"

const CACHE_KEY = "astral_jobs_last_fetch"
const CACHE_TTL = import.meta.env.DEV ? 5_000 : 10 * 60 * 1000

function mapJobRow(
  row: any
): Job & { sync_status: "synced"; updated_at: string } {
  const { content_type, ...rest } = row
  return {
    ...rest,
    contentType: content_type ?? "job",
    sync_status: "synced",
    updated_at: row.updated_at ?? new Date().toISOString(),
  }
}

export async function fetchJobs(): Promise<Job[]> {
  const last = Number(localStorage.getItem(CACHE_KEY) || 0)
  const now = Date.now()

  if (now - last < CACHE_TTL) {
    const cached = await db.jobs.toArray()
    if (cached.length > 0) return cached as unknown as Job[]
  }

  const { data, error } = await supabase
    .from("jobs")
    .select("*")
    .order("name", { ascending: true })

  if (error) {
    console.error("Failed to fetch jobs", error)
    const cached = await db.jobs.toArray()
    return cached as unknown as Job[]
  }

  if (data) {
    const rows = data.map(mapJobRow)
    await db.jobs.clear()
    await db.jobs.bulkPut(rows)
    localStorage.setItem(CACHE_KEY, String(now))
  }

  return (data ?? []).map(mapJobRow) as Job[]
}