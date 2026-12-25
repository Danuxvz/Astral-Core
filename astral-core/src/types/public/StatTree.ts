import type { StatKey } from "../character/Stats"

/** Stats that can be granted by a constellation star. CG and SP remain currencies. */
export type StatTreeStat = Exclude<StatKey, "cg" | "sp"> | "stat"
export type StatTreeFixedStat = Exclude<StatTreeStat, "stat">

export const PRIMARY_STAT_TREE_STATS = ["mig", "dex", "wlp", "int", "stl"] as const
export type PrimaryStatTreeStat = typeof PRIMARY_STAT_TREE_STATS[number]

/** A virtual root represents an Astral Core class on the constellation board. */
export interface StatTreeRoot {
  core_id: string
  x: number
  y: number
  /** Permanent bonuses granted immediately when this class is unlocked. */
  rewards: StatTreeReward[]
}

export interface StatTreeReward {
  stat: StatTreeFixedStat
  value: number
}

/** A clickable stat upgrade. It costs one level regardless of its numeric bonus. */
export interface StatTreeNode {
  id: string
  /** The class branch this star visually belongs to; links may cross branches. */
  core_id: string
  stat: StatTreeStat
  value: number
  x: number
  y: number
}

/** Links are undirected; multiple links per node are supported. */
export interface StatTreeConnection {
  id: string
  from_id: string
  to_id: string
}

export interface CatalogStatTree {
  roots: StatTreeRoot[]
  nodes: StatTreeNode[]
  connections: StatTreeConnection[]
}

export const EMPTY_STAT_TREE: CatalogStatTree = {
  roots: [],
  nodes: [],
  connections: [],
}

export function statTreeRootId(coreId: string): string {
  return `core:${coreId}`
}

export const STAT_TREE_STAT_OPTIONS: { value: StatTreeStat; label: string }[] = [
  { value: "stat", label: "STAT" },
  { value: "mig", label: "MIG" },
  { value: "dex", label: "DEX" },
  { value: "wlp", label: "WLP" },
  { value: "int", label: "INT" },
  { value: "stl", label: "STL" },
  { value: "hp", label: "HP" },
  { value: "ep", label: "EP" },
  { value: "df", label: "DF" },
  { value: "dm", label: "DM" },
  { value: "impr", label: "IMPR" },
  { value: "mov", label: "MOV" },
  { value: "atk", label: "ATK" },
  { value: "dmg", label: "DMG" },
  { value: "equip", label: "EQUIP" },
  { value: "jobs", label: "JOBS" },
]

export const STAT_TREE_ROOT_STAT_OPTIONS: { value: StatTreeFixedStat; label: string }[] =
  STAT_TREE_STAT_OPTIONS.filter((option) => option.value !== "stat") as { value: StatTreeFixedStat; label: string }[]

export function isPrimaryStatTreeStat(stat: StatTreeStat): boolean {
  return stat === "stat" || (PRIMARY_STAT_TREE_STATS as readonly string[]).includes(stat)
}

export function defaultStatTreeValue(stat: StatTreeStat): number {
  return isPrimaryStatTreeStat(stat) ? 2 : 1
}

export function getStatTreeStatLabel(stat: StatTreeStat): string {
  return STAT_TREE_STAT_OPTIONS.find((option) => option.value === stat)?.label ?? stat.toUpperCase()
}

function clampBoardPosition(x: number, y: number, maxRadius: number): { x: number; y: number } {
  const dx = x - 500
  const dy = y - 500
  const distance = Math.hypot(dx, dy)
  if (distance <= maxRadius || distance === 0) return { x, y }
  const scale = maxRadius / distance
  return { x: 500 + dx * scale, y: 500 + dy * scale }
}

export function normalizeCatalogStatTree(value: unknown): CatalogStatTree {
  if (!value || typeof value !== "object") return { roots: [], nodes: [], connections: [] }
  const raw = value as Partial<CatalogStatTree>
  const validStats = new Set(STAT_TREE_STAT_OPTIONS.map((option) => option.value))
  const validRootStats = new Set(STAT_TREE_ROOT_STAT_OPTIONS.map((option) => option.value))
  const roots = Array.isArray(raw.roots) ? raw.roots.filter((root): root is StatTreeRoot =>
    Boolean(root && typeof root.core_id === "string" && Number.isFinite(root.x) && Number.isFinite(root.y)),
  ).map((root) => ({
    core_id: root.core_id,
    ...clampBoardPosition(Number(root.x), Number(root.y), 405),
    rewards: Array.isArray(root.rewards) ? root.rewards.filter((reward) =>
      Boolean(reward && validRootStats.has(reward.stat) && Number.isFinite(reward.value) && reward.value !== 0),
    ).map((reward) => ({ stat: reward.stat, value: Number(reward.value) })) : [],
  })) : []
  const nodes = Array.isArray(raw.nodes) ? raw.nodes.filter((node): node is StatTreeNode =>
    Boolean(node && typeof node.id === "string" && typeof node.core_id === "string" && validStats.has(node.stat) && Number.isFinite(node.value) && node.value !== 0 && Number.isFinite(node.x) && Number.isFinite(node.y)),
  ).map((node) => ({
    id: node.id,
    core_id: node.core_id,
    stat: node.stat,
    value: Number(node.value),
    ...clampBoardPosition(Number(node.x), Number(node.y), 425),
  })) : []
  const nodeIds = new Set(nodes.map((node) => node.id))
  const rootIds = new Set(roots.map((root) => statTreeRootId(root.core_id)))
  const connections = Array.isArray(raw.connections) ? raw.connections.filter((edge): edge is StatTreeConnection =>
    Boolean(edge && typeof edge.id === "string" && typeof edge.from_id === "string" && typeof edge.to_id === "string" && edge.from_id !== edge.to_id && (nodeIds.has(edge.from_id) || rootIds.has(edge.from_id)) && (nodeIds.has(edge.to_id) || rootIds.has(edge.to_id))),
  ).map((edge) => ({ id: edge.id, from_id: edge.from_id, to_id: edge.to_id })) : []
  return { roots, nodes, connections }
}


/** Nodes directly reachable from a purchased star or an unlocked class root. */
export function getReachableStatTreeNodeIds(
  graph: CatalogStatTree | null | undefined,
  unlockedCoreIds: Iterable<string>,
  ownedNodeIds: Iterable<string>,
): Set<string> {
  if (!graph) return new Set()
  const roots = new Set(Array.from(unlockedCoreIds, statTreeRootId))
  const owned = new Set(ownedNodeIds)
  const reachable = new Set<string>()
  for (const node of graph.nodes) {
    if (owned.has(node.id)) continue
    const isConnected = graph.connections.some((edge) => {
      const neighbor = edge.from_id === node.id
        ? edge.to_id
        : edge.to_id === node.id
          ? edge.from_id
          : null
      if (!neighbor) return false
      return neighbor.startsWith("core:") ? roots.has(neighbor) : owned.has(neighbor)
    })
    if (isConnected) reachable.add(node.id)
  }
  return reachable
}

/**
 * Prevent removing a bridge star when doing so would strand another purchased
 * star away from every unlocked class root.
 */
export function areOwnedStatNodesConnected(
  graph: CatalogStatTree | null | undefined,
  unlockedCoreIds: Iterable<string>,
  ownedNodeIds: Iterable<string>,
): boolean {
  if (!graph) return true
  const roots = new Set(Array.from(unlockedCoreIds, statTreeRootId))
  const owned = new Set(ownedNodeIds)
  if (owned.size === 0) return true
  const reached = new Set<string>()
  const queue: string[] = [...roots]
  const visited = new Set<string>(queue)
  while (queue.length > 0) {
    const current = queue.shift()!
    for (const edge of graph.connections) {
      const neighbor = edge.from_id === current ? edge.to_id : edge.to_id === current ? edge.from_id : null
      if (!neighbor || visited.has(neighbor)) continue
      visited.add(neighbor)
      if (owned.has(neighbor)) {
        reached.add(neighbor)
        queue.push(neighbor)
      }
    }
  }
  return [...owned].every((nodeId) => reached.has(nodeId))
}
