import type { Catalog } from "../public/Catalog"
import type { AstralCore } from "../public/AstralCore"
import type { StatTreeNode } from "../public/StatTree"
import type { StatKey } from "../character/Stats"

export interface StatTreeViewProps {
  catalog: Catalog
  cores: AstralCore[]
  interactive?: boolean
  initialAstralCoreId?: string | null
  unlockedCoreIds?: string[]
  ownedNodeIds?: string[]
  ownedStatByNodeId?: Record<string, StatKey>
  levelsUsed?: number
  totalLevels?: number
  busyNodeId?: string | null
  onNodeClick?: (node: StatTreeNode) => void
}

export interface StatTreePoint {
  x: number
  y: number
}

export type StatTreeStudioSelection = { type: "core" | "node"; id: string } | null

export interface StatTreeStudioDragTarget {
  type: "core" | "node"
  id: string
}

export interface StatTreeStudioBoardPoint {
  id: string
  x: number
  y: number
}
