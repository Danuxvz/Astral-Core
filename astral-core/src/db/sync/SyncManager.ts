import { pushCharacterData } from "./Push"
import { pullCharacterData } from "./Pull"

// Character Manager actions can request a sync from multiple components at
// nearly the same time. Share the in-flight run per user instead of starting
// overlapping push/pull cycles against the same local database.
const activeSyncs = new Map<string, Promise<void>>()

export function runSync(userId: string): Promise<void> {
  const active = activeSyncs.get(userId)
  if (active) return active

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
