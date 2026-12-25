export interface SyncMeta {
  sync_status?: "synced" | "pending" | "error"
  updated_at: string
}

export interface SyncQueueItem {
  id: string
  table: string
  entity_id: string
  /** Column used to identify the remote row; defaults to the conventional id column. */
  key_column?: string
  action: "create" | "update" | "delete"
  payload?: any
  created_at: string
}

export type LocalContent<T> = T & SyncMeta
