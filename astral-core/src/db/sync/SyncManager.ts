import { pushCharacterData } from "./Push"
import { pullCharacterData } from "./Pull"

// Local edits are pushed on every requested sync. Remote polling is more
// expensive, so repeated UI mutations share a short delta-pull window.
const DELTA_PULL_INTERVAL_MS = 30_000
const FULL_REFRESH_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000
const FULL_REFRESH_DELAY_MS = 12_000
const EPOCH = new Date(0).toISOString()

const activeSyncs = new Map<string, Promise<void>>()
const followUpRequested = new Set<string>()
const fullPullRequested = new Set<string>()
const fullRefreshTimers = new Map<string, ReturnType<typeof setTimeout>>()

function getTimestamp(value: string | null): number | null {
  if (!value) return null
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : null
}

/** Give React/browser a chance to paint the Dexie-backed screen before pulling. */
function yieldToPaint(): Promise<void> {
  return new Promise((resolve) => {
    let finished = false
    const finish = () => {
      if (finished) return
      finished = true
      clearTimeout(fallback)
      resolve()
    }
    // requestAnimationFrame gives the local screen a paint opportunity. The
    // timeout prevents a hidden/background tab from waiting forever when RAF
    // is suspended by the browser.
    const fallback = setTimeout(finish, 150)
    if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
      window.requestAnimationFrame(() => window.requestAnimationFrame(finish))
    } else {
      setTimeout(finish, 0)
    }
  })
}

export function runSync(userId: string, options: { forcePull?: boolean } = {}): Promise<void> {
  const active = activeSyncs.get(userId)
  if (active) {
    // A local mutation arriving mid-sync requests one additional push pass.
    // Preserve a requested full pull when the scheduled background refresh
    // encounters a sync already in progress.
    followUpRequested.add(userId)
    if (options.forcePull) fullPullRequested.add(userId)

    const runFollowUp = async () => {
      if (!followUpRequested.has(userId)) return
      followUpRequested.delete(userId)
      const forcePull = fullPullRequested.delete(userId)
      await runSync(userId, { forcePull })
    }
    return active.then(runFollowUp, runFollowUp)
  }

  const sync = performSync(userId, options.forcePull === true).finally(() => {
    if (activeSyncs.get(userId) === sync) activeSyncs.delete(userId)
  })
  activeSyncs.set(userId, sync)
  return sync
}

async function performSync(userId: string, forcePull: boolean): Promise<void> {
  console.log("🔄 Sync started")

  // Push local changes immediately; this path is never throttled.
  await pushCharacterData(userId)

  const syncKey = `lastSync_${userId}`
  const fullSyncKey = `lastFullSync_${userId}`
  const storedCursor = localStorage.getItem(syncKey)
  const storedCursorTime = getTimestamp(storedCursor)
  const cursor = storedCursorTime === null ? null : storedCursor
  const shouldPull = forcePull || cursor === null || Date.now() - (storedCursorTime ?? 0) >= DELTA_PULL_INTERVAL_MS

  if (shouldPull) {
    // The app calls runSync after hydrating the local roster. Yield two frames
    // before starting network reads so the local screen gets its first paint.
    await yieldToPaint()

    // Use the request start time as the next cursor. Changes committed while
    // this pull is running are then safely included in the following delta.
    const pullStartedAt = new Date().toISOString()
    const pullCursor = forcePull ? EPOCH : (cursor ?? EPOCH)
    await pullCharacterData(userId, pullCursor)

    // Only advance cursors after every requested table succeeded. Pull errors
    // now reject instead of being logged and silently skipped.
    localStorage.setItem(syncKey, pullStartedAt)
    if (forcePull || cursor === null) localStorage.setItem(fullSyncKey, pullStartedAt)
    if (forcePull && typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("astral-core:character-full-refresh", { detail: { userId } }))
    }
  } else {
    console.log("⏭️ Remote delta pull skipped; local changes were still pushed")
  }

  if (!forcePull) scheduleFullRefresh(userId)
  console.log("✅ Sync complete")
}

/**
 * Schedule an occasional full re-fetch after the local UI has settled.
 * It is deliberately not awaited by the screen. The first-ever pull is
 * already a full initial download and records its own full-refresh timestamp.
 */
function scheduleFullRefresh(userId: string): void {
  if (fullRefreshTimers.has(userId)) return

  const fullSyncKey = `lastFullSync_${userId}`
  const lastFullSync = getTimestamp(localStorage.getItem(fullSyncKey))
  if (lastFullSync !== null && Date.now() - lastFullSync < FULL_REFRESH_INTERVAL_MS) return

  const timer = setTimeout(() => {
    fullRefreshTimers.delete(userId)
    const latestFullSync = getTimestamp(localStorage.getItem(fullSyncKey))
    if (latestFullSync !== null && Date.now() - latestFullSync < FULL_REFRESH_INTERVAL_MS) return

    void runSync(userId, { forcePull: true }).catch((error) => {
      // Leave the old timestamp intact so a later sync/session retries it.
      console.warn("Background full character refresh failed; it will retry later", error)
    })
  }, FULL_REFRESH_DELAY_MS)

  fullRefreshTimers.set(userId, timer)
}
