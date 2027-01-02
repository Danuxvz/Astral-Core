import { supabase } from "../db/Supabase"
import { db } from "../db/Dexie"
import type { Job } from "../types/Types"

const CACHE_KEY = "astral_jobs_last_fetch_v2"
const CACHE_TTL = import.meta.env.DEV ? 5_000 : 10 * 60 * 1000

function mapJobRow(row: any): Job & { sync_status: "synced"; updated_at: string } {
  const { content_type, ...rest } = row
  return {
    ...rest,
    contentType: content_type ?? "job",
    expert_effect: row.expert_effect ?? null,
    rp_merit: Number(row.rp_merit ?? 0),
    rp_cost: Number(row.rp_cost ?? 0),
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
    .eq("status", "active")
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

/** Fetches a job by ID without applying the public/active catalog filter. */
export async function fetchJobById(id: string): Promise<Job | null> {
  const { data, error } = await supabase
    .from("jobs")
    .select("*")
    .eq("id", id)
    .maybeSingle()

  if (error) {
    console.error("Failed to fetch job", error)
    const cached = await db.jobs.get(id)
    return cached ? cached as unknown as Job : null
  }

  if (!data) return null
  const job = mapJobRow(data)
  // Keep the shared jobs cache limited to public catalog rows. Hidden jobs
  // may still be assigned from this direct lookup without leaking into it.
  if (job.status !== "hidden") await db.jobs.put(job)
  return job
}

/** User's own jobs — includes hidden. Bypasses the active filter. */
export async function fetchUserJobs(userId: string): Promise<Job[]> {
  const { data, error } = await supabase
    .from("jobs")
    .select("*")
    .eq("created_by", userId)
    .order("name", { ascending: true })

  if (error) {
    console.error("Failed to fetch user jobs", error)
    return []
  }

  return (data ?? []).map(mapJobRow) as Job[]
}

export async function saveJob(payload: {
  id: string
  created_by: string
  creator_tag?: string | null
  name: string
  description: string
  effects: string
  expert_effect?: string | null
  expert: boolean
  catalog_id?: string | null
  rp_merit?: number
  rp_cost?: number
  status?: "active" | "hidden"
}): Promise<void> {
  const { error } = await supabase.from("jobs").upsert({
    id: payload.id,
    created_by: payload.created_by,
    creator_tag: payload.creator_tag ?? null,
    name: payload.name,
    description: payload.description,
    content_type: "job",
    effects: payload.effects,
    expert_effect: payload.expert_effect ?? null,
    expert: payload.expert,
    catalog_id: payload.catalog_id ?? null,
    rp_merit: payload.rp_merit ?? 0,
    rp_cost: payload.rp_cost ?? 0,
    status: payload.status ?? "active",
    updated_at: new Date().toISOString(),
  })
  if (error) throw error
  localStorage.removeItem(CACHE_KEY)
}

export async function deleteJob(id: string): Promise<void> {
  const { error } = await supabase.from("jobs").delete().eq("id", id)
  if (error) throw error
  localStorage.removeItem(CACHE_KEY)
}
