import type { Session } from "@supabase/supabase-js"
import { db } from "../db/Dexie"
import type { DraftContentType, DraftRecord } from "../types/Types"

export function resolveDraftUserId(session: Session | null): string {
  return session?.user?.id ?? "anonymous"
}

/**
 * Upsert a draft for `(type, user_id, originId)`.
 * `originId = null` for new content, or the id of the existing content
 * being edited. Multi-draft: one per origin.
 */
export async function saveDraft(
  type: DraftContentType,
  userId: string,
  originId: string | null,
  payload: unknown
): Promise<string> {
  const now = new Date().toISOString()
  const existing = await findDraftForOrigin(type, userId, originId)

  if (existing) {
    await db.drafts.update(existing.id, { payload, updated_at: now })
    return existing.id
  }

  const id = crypto.randomUUID()
  const record: DraftRecord = {
    id,
    type,
    user_id: userId,
    payload,
    published_id: originId,
    created_at: now,
    updated_at: now,
  }
  await db.drafts.put(record)
  return id
}

export async function findDraftForOrigin(
  type: DraftContentType,
  userId: string,
  originId: string | null
): Promise<DraftRecord | null> {
  const all = await db.drafts.where({ type, user_id: userId }).toArray()
  const match = all.filter((d) => d.published_id === originId)
  if (match.length === 0) return null
  return match.sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0]
}

/** All drafts for a user of a given type, most recent first. */
export async function listDraftsOfType(
  type: DraftContentType,
  userId: string
): Promise<DraftRecord[]> {
  const all = await db.drafts.where({ type, user_id: userId }).toArray()
  return all.sort((a, b) => b.updated_at.localeCompare(a.updated_at))
}

export async function clearDraftById(draftId: string): Promise<void> {
  await db.drafts.delete(draftId)
}

export async function clearDraftForOrigin(
  type: DraftContentType,
  userId: string,
  originId: string | null
): Promise<void> {
  const d = await findDraftForOrigin(type, userId, originId)
  if (d) await db.drafts.delete(d.id)
}