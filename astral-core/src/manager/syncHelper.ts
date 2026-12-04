export function markDirty<T extends Record<string, any>>(
  record: T
): T & { sync_status: 'pending'; updated_at: string } {
  return {
    ...record,
    sync_status: 'pending' as const,
    updated_at: new Date().toISOString()
  }
}