import { useMemo } from "react"
import type { StatTreeViewProps, StatTreePoint, StatTreeStat } from "../../../../types/Types"
import { getStatTreeStatLabel, statTreeRootId, getReachableStatTreeNodeIds, isPrimaryStatTreeStat } from "../../../../types/Types"

function defaultRootPosition(index: number, count: number): StatTreePoint {
  const angle = -Math.PI / 2 + (Math.PI * 2 * index) / Math.max(1, count)
  return { x: 500 + Math.cos(angle) * 330, y: 500 + Math.sin(angle) * 330 }
}

function formatBonus(stat: StatTreeStat, value: number, resolvedStat?: string): string {
  const label = stat === "stat" && resolvedStat ? resolvedStat.toUpperCase() : getStatTreeStatLabel(stat)
  return `${label} ${value > 0 ? "+" : ""}${value}`
}

export default function StatTreeView({
  catalog,
  cores,
  interactive = false,
  initialAstralCoreId = null,
  unlockedCoreIds = [],
  ownedNodeIds = [],
  ownedStatByNodeId = {},
  levelsUsed,
  totalLevels,
  busyNodeId = null,
  onNodeClick,
}: StatTreeViewProps) {
  const graph = catalog.stat_tree
  const color = catalog.color || "#7aa2f7"
  const roots = useMemo(() => {
    const configured = new Map((graph?.roots ?? []).map((root) => [root.core_id, root]))
    return cores.map((core, index) => {
      const saved = configured.get(core.id)
      const fallback = defaultRootPosition(index, cores.length)
      return {
        id: statTreeRootId(core.id),
        core,
        x: saved?.x ?? fallback.x,
        y: saved?.y ?? fallback.y,
        rewards: saved?.rewards ?? [],
      }
    })
  }, [cores, graph?.roots])

  const points = useMemo(() => {
    const map = new Map<string, StatTreePoint>()
    for (const root of roots) map.set(root.id, { x: root.x, y: root.y })
    for (const node of graph?.nodes ?? []) map.set(node.id, { x: node.x, y: node.y })
    return map
  }, [graph?.nodes, roots])

  const rootUnlockedIds = useMemo(() => new Set([
    ...(initialAstralCoreId ? [initialAstralCoreId] : []),
    ...unlockedCoreIds,
  ]), [initialAstralCoreId, unlockedCoreIds])
  const owned = useMemo(() => new Set(ownedNodeIds), [ownedNodeIds])
  const reachable = useMemo(() => getReachableStatTreeNodeIds(
    graph,
    rootUnlockedIds,
    owned,
  ), [graph, owned, rootUnlockedIds])

  if (!graph || (roots.length === 0 && (graph.nodes?.length ?? 0) === 0)) {
    return <div className="stat-tree-empty">This constellation does not have a stat constellation yet.</div>
  }

  const endpointIsActive = (id: string) => {
    if (!interactive) return true
    if (id.startsWith("core:")) return rootUnlockedIds.has(id.slice("core:".length))
    return owned.has(id)
  }

  return (
    <section
      className={`stat-tree-stage${interactive ? " is-interactive" : ""}`}
      style={{ "--stat-tree-color": color } as React.CSSProperties}
    >
      <div className="stat-tree-stage-heading">
        <div>
          <span className="stat-tree-stage-kicker">CONSTELLATION PROGRESSION</span>
          <h3>Stat constellation</h3>
        </div>
      </div>
      <div className="stat-tree-board-shell">
        <svg className="stat-tree-board" viewBox="0 0 1000 1000" role="img" aria-label={`${catalog.name} stat constellation`}>
          <defs>
            <radialGradient id="stat-tree-board-glow">
              <stop offset="0%" stopColor={color} stopOpacity="0.11" />
              <stop offset="100%" stopColor={color} stopOpacity="0" />
            </radialGradient>
            <filter id="stat-tree-star-glow" x="-80%" y="-80%" width="260%" height="260%">
              <feGaussianBlur stdDeviation="6" result="blur" />
              <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
            </filter>
          </defs>
          <circle cx="500" cy="500" r="474" fill="url(#stat-tree-board-glow)" />
          <circle cx="500" cy="500" r="468" className="stat-tree-board-boundary" />
          <g className="stat-tree-links">
            {(graph.connections ?? []).map((edge) => {
              const from = points.get(edge.from_id)
              const to = points.get(edge.to_id)
              if (!from || !to) return null
              const active = endpointIsActive(edge.from_id) && endpointIsActive(edge.to_id)
              return (
                <line
                  key={edge.id}
                  className={active ? "is-active" : "is-locked"}
                  x1={from.x}
                  y1={from.y}
                  x2={to.x}
                  y2={to.y}
                />
              )
            })}
          </g>

          {roots.map((root) => {
            const unlocked = !interactive || rootUnlockedIds.has(root.core.id)
            return (
              <g key={root.id} className={`stat-tree-root${unlocked ? " is-unlocked" : " is-locked"}`}>
                <circle cx={root.x} cy={root.y} r="59" className="stat-tree-root-halo" />
                <circle cx={root.x} cy={root.y} r="48" className="stat-tree-root-core" />
                {root.core.icon && /^(https?:|\/|data:)/.test(root.core.icon)
                  ? <image className="stat-tree-root-image" href={root.core.icon} x={root.x - 21} y={root.y - 31} width="42" height="42" preserveAspectRatio="xMidYMid meet" />
                  : <text x={root.x} y={root.y - 5} className="stat-tree-root-icon">{root.core.icon || "✦"}</text>}
                <text x={root.x} y={root.y + 16} className="stat-tree-root-name">{root.core.name.length > 16 ? `${root.core.name.slice(0, 14)}…` : root.core.name}</text>
                {root.rewards.length > 0 && (
                  <text x={root.x} y={root.y + 75} className="stat-tree-root-reward">
                    {root.rewards.map((reward) => formatBonus(reward.stat, reward.value)).join(" · ")}
                  </text>
                )}
              </g>
            )
          })}

          {(graph.nodes ?? []).map((node) => {
            const isOwned = owned.has(node.id)
            const isConnected = reachable.has(node.id)
            const resolvedStat = ownedStatByNodeId[node.id]
            const displayBonus = formatBonus(node.stat, node.value, resolvedStat)
            const squareNode = isPrimaryStatTreeStat(node.stat)
            const hasAvailableProgression = levelsUsed === undefined || totalLevels === undefined || levelsUsed < totalLevels
            const canPurchase = isConnected && hasAvailableProgression && !busyNodeId
            const isBusy = busyNodeId === node.id
            const canToggle = !isBusy && (isOwned || canPurchase)
            const stateClass = !interactive ? "is-preview" : isOwned ? "is-owned" : "is-locked"
            return (
              <g
                key={node.id}
                className={`stat-tree-star ${stateClass}${isBusy ? " is-busy" : ""}${isConnected && !isOwned ? " is-reachable" : ""}`}
                role={interactive && canToggle ? "button" : undefined}
                tabIndex={interactive && canToggle ? 0 : undefined}
                aria-label={`${displayBonus}${!interactive ? "" : isOwned ? ", unlocked; click to remove progression" : canPurchase ? ", available stat progression" : isConnected ? ", connected but no stat progression slots available" : ", locked"}`}
                onClick={() => { if (interactive && canToggle) onNodeClick?.(node) }}
                onKeyDown={(event) => {
                  if ((event.key === "Enter" || event.key === " ") && interactive && canToggle) {
                    event.preventDefault()
                    onNodeClick?.(node)
                  }
                }}
              >
                {isOwned && <circle cx={node.x} cy={node.y} r="42" className="stat-tree-star-glow" filter="url(#stat-tree-star-glow)" />}
                {squareNode ? (
                  <>
                    <rect x={node.x - 34} y={node.y - 34} width="68" height="68" rx="9" className="stat-tree-star-disc stat-tree-star-disc-square" />
                    <rect x={node.x - 28} y={node.y - 28} width="56" height="56" rx="6" className="stat-tree-star-inner stat-tree-star-inner-square" />
                  </>
                ) : (
                  <>
                    <circle cx={node.x} cy={node.y} r="34" className="stat-tree-star-disc" />
                    <circle cx={node.x} cy={node.y} r="28" className="stat-tree-star-inner" />
                  </>
                )}
                <text x={node.x} y={node.y - 2} className="stat-tree-star-stat">{node.stat === "stat" && isOwned && resolvedStat ? resolvedStat.toUpperCase() : getStatTreeStatLabel(node.stat)}</text>
                <text x={node.x} y={node.y + 18} className="stat-tree-star-value">{node.value > 0 ? `+${node.value}` : node.value}</text>
                {isBusy && <text x={node.x} y={node.y + 57} className="stat-tree-star-state">Saving…</text>}
              </g>
            )
          })}
        </svg>
      </div>
      <div className="stat-tree-legend">
        <span><i className="is-root" /> Astral Core unlocked</span>
        <span><i className="is-owned" /> Stat progression taken</span>
        <span><i className="is-locked" /> Not taken</span>
      </div>
    </section>
  )
}
