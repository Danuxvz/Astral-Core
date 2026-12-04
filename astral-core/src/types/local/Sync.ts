export interface SyncMeta {
  sync_status?: "synced" | "pending" | "error"
  updated_at: string
}

export interface SyncQueueItem {
  id: string
  table: string
  entity_id: string
  action: "create" | "update" | "delete"
  payload?: any
  created_at: string
}


export type LocalContent<T> = T & SyncMeta