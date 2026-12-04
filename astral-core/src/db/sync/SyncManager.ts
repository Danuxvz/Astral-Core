import { pushCharacterData } from "./Push"
import { pullCharacterData } from "./Pull"

export async function runSync(userId: string) {
  console.log("🔄 Sync started")

  // 1. Push locally modified character data
  await pushCharacterData(userId)

  // 2. Pull remote changes that are newer than lastSync
  const lastSync = localStorage.getItem(`lastSync_${userId}`) || new Date(0).toISOString()
  await pullCharacterData(userId, lastSync)
  localStorage.setItem(`lastSync_${userId}`, new Date().toISOString())

  console.log("✅ Sync complete")
}