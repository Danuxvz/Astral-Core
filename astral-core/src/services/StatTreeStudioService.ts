import { supabase } from "../db/Supabase"
import type { CatalogStatTree } from "../types/Types"
import { normalizeCatalogStatTree } from "../types/Types"

export async function saveCatalogStatTree(catalogId: string, graph: CatalogStatTree): Promise<void> {
  const safeGraph = normalizeCatalogStatTree(graph)
  const { error } = await supabase
    .from("catalogs")
    .update({ stat_tree: safeGraph, updated_at: new Date().toISOString() })
    .eq("id", catalogId)
  if (error) throw error
  localStorage.removeItem("astral_catalogs_last_fetch")
}
