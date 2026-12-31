import { pushCharacterData } from "./Push"
import { pullCharacterData } from "./Pull"

// Character Manager actions can request a sync from multiple components at
// nearly the same time. Share the in-flight run per user instead of starting
// overlapping push/pull cycles against the same local database.
const activeSyncs = new Map<string, Promise<void>>()
const followUpRequested = new Set<string>()

export function runSync(userId: string): Promise<void> {
  const active = activeSyncs.get(userId)
  if (active) {
    // A mutation can be queued while a sync is already processing its queue.
    // Schedule one fresh pass after the active pass so its tombstone is not
    // left waiting until some unrelated future action.
    followUpRequested.add(userId)
    const runFollowUp = async () => {
      if (!followUpRequested.has(userId)) return
      followUpRequested.delete(userId)
      await runSync(userId)
    }
    // A failed in-flight sync must not strand mutations requested during it.
    return active.then(runFollowUp, runFollowUp)
  }

  const sync = performSync(userId).finally(() => {
    if (activeSyncs.get(userId) === sync) activeSyncs.delete(userId)
  })
  activeSyncs.set(userId, sync)
  return sync
}

async function performSync(userId: string): Promise<void> {
  console.log("🔄 Sync started")

  // 1. Push locally modified character data.
  await pushCharacterData(userId)

  // 2. Pull remote changes newer than the last completed sync.
  const lastSync = localStorage.getItem(`lastSync_${userId}`) || new Date(0).toISOString()
  await pullCharacterData(userId, lastSync)
  localStorage.setItem(`lastSync_${userId}`, new Date().toISOString())

  console.log("✅ Sync complete")
}
