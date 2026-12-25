import type {
  CharacterModule,
  CharacterPerk,
  CharacterSecondaryStats,
  CharacterUnlockedCore,
} from "./Character"
import type { LocalContent } from "../local/Sync"
import type { Perk } from "../core/Perk"
import type { StatKey, StatModifier } from "./Stats"
import type { PrimaryStatTreeStat, StatTreeNode } from "../public/StatTree"
import type { AstralCore } from "../public/AstralCore"
import type { Catalog } from "../public/Catalog"
import type { Module } from "../core/Module"

export interface CharacterLaboratoryPurchaseResult {
  cost: number
  cgRemaining: number
  cgInvested: number
  level: number
}

export interface CharacterLaboratoryCancellationResult {
  refunded: number
  cgRemaining: number
  cgInvested: number
  level: number
}

export interface CharacterLaboratoryClassPurchaseResult {
  cost: number
  cgRemaining: number
  cgInvested: number
  level: number
  modulesGranted: number
  perkGranted: boolean
}

export interface CharacterLaboratoryPerkPurchaseResult {
  earned: boolean
  levelsUsed: number
  totalLevels: number
  levelCost: number
}

export interface CharacterLaboratorySnapshot {
  secondaryStats: LocalContent<CharacterSecondaryStats> | undefined
  modules: LocalContent<CharacterModule>[]
  perks: LocalContent<CharacterPerk>[]
  unlockedCores: LocalContent<CharacterUnlockedCore>[]
  statModifiers: LocalContent<StatModifier>[]
}

export interface StatTreePurchaseResult {
  node: StatTreeNode
  effectiveStat: StatKey
  owned: boolean
  levelsUsed: number
  totalLevels: number
  levelCost: number
}

export interface LaboratoryConstellationViewProps {
  catalog: Catalog
  cores: AstralCore[]
  modules: Module[]
  ownedModulesById: Record<string, CharacterModule>
  ownedPerkIds: string[]
  ownedCoreIds: string[]
  initialAstralCoreId: string | null
  cgBalance: number
  levelsUsed: number
  totalLevels: number
  ownedStatNodeIds: string[]
  ownedStatByNodeId: Record<string, StatKey>
  busyStatNodeId: string | null
  busyModuleId: string | null
  busyCoreId: string | null
  busyPerkId: string | null
  getModulePrice: (module: Module, catalog: Catalog) => number | null
  getClassPrice: (core: AstralCore) => number | null
  onToggleModule: (module: Module) => void
  onUnlockClass: (core: AstralCore) => void
  onPurchasePerk: (perk: Perk, core: AstralCore) => void
  onPurchaseStatNode: (node: StatTreeNode, selectedStat?: PrimaryStatTreeStat) => void
  onBack: () => void
  onPrevious: () => void
  onNext: () => void
}

export type LaboratoryViewMode = "modules" | "stats"
