import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Navigate } from "react-router-dom"
import { useSession } from "../../../../db/useSession"
import { useCatalogStore } from "../../../../db/store/CatalogStore"
import type {
  AdminAstralCoreData,
} from "../../../../services/AdminAstralCoreService"
import { fetchAdminAstralCoreData, invalidateAdminStudioCaches } from "../../../../services/AdminAstralCoreService"
import { saveCatalogStatTree } from "../../../../services/StatTreeStudioService"
import { isAdminSession } from "../../../../services/CreatorService"
import type {
  Catalog,
  CatalogStatTree,
  StatTreeNode,
  StatTreeRoot,
  StatTreeStat,
  StatTreeReward,
} from "../../../../types/Types"
import {
  defaultStatTreeValue,
  normalizeCatalogStatTree,
  STAT_TREE_STAT_OPTIONS,
  STAT_TREE_ROOT_STAT_OPTIONS,
  statTreeRootId,
  getStatTreeStatLabel,
  isPrimaryStatTreeStat,
  type StatTreeStudioSelection,
  type StatTreeStudioDragTarget,
  type StatTreeStudioBoardPoint,
} from "../../../../types/Types"
import "../../../styles/StatTreeStudio.scss"


function fallbackRoot(index: number, count: number): { x: number; y: number } {
  const angle = -Math.PI / 2 + Math.PI * 2 * index / Math.max(count, 1)
  return { x: 500 + Math.cos(angle) * 325, y: 500 + Math.sin(angle) * 325 }
}

function prepareGraph(catalog: Catalog, cores: AdminAstralCoreData["astralCores"]): CatalogStatTree {
  const existing = normalizeCatalogStatTree(catalog.stat_tree)
  const byCore = new Map(existing.roots.map((root) => [root.core_id, root]))
  const roots: StatTreeRoot[] = cores.map((core, index) => {
    const saved = byCore.get(core.id)
    const position = fallbackRoot(index, cores.length)
    return saved ?? { core_id: core.id, ...position, rewards: [] }
  })
  const validCoreIds = new Set(roots.map((root) => root.core_id))
  const nodes = existing.nodes.filter((node) => validCoreIds.has(node.core_id))
  const validPointIds = new Set([...roots.map((root) => statTreeRootId(root.core_id)), ...nodes.map((node) => node.id)])
  const connections = existing.connections.filter((edge) => validPointIds.has(edge.from_id) && validPointIds.has(edge.to_id))
  return { roots, nodes, connections }
}

function displayValue(stat: StatTreeStat, value: number) {
  return `${getStatTreeStatLabel(stat)} ${value > 0 ? "+" : ""}${value}`
}

function clampBoardPosition(x: number, y: number, maxRadius: number): { x: number; y: number } {
  const dx = x - 500
  const dy = y - 500
  const distance = Math.hypot(dx, dy)
  if (distance <= maxRadius || distance === 0) return { x, y }
  const scale = maxRadius / distance
  return { x: 500 + dx * scale, y: 500 + dy * scale }
}

export default function StatTreeStudioPage() {
  const { session, loading: sessionLoading } = useSession()
  const refreshCatalogStore = useCatalogStore((state) => state.loadCatalogs)
  const [data, setData] = useState<AdminAstralCoreData>({ astralCores: [], catalogs: [], modules: [], perks: [] })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [catalogId, setCatalogId] = useState("")
  const [graph, setGraph] = useState<CatalogStatTree>({ roots: [], nodes: [], connections: [] })
  const [selection, setSelection] = useState<StatTreeStudioSelection>(null)
  const [connectMode, setConnectMode] = useState(false)
  const [connectFrom, setConnectFrom] = useState<string | null>(null)
  const [newNodeCoreId, setNewNodeCoreId] = useState("")
  const svgRef = useRef<SVGSVGElement | null>(null)
  const dragRef = useRef<StatTreeStudioDragTarget | null>(null)
  const savedGraphSnapshotRef = useRef("")

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const fresh = await fetchAdminAstralCoreData()
      setData(fresh)
      setCatalogId((current) => current && fresh.catalogs.some((catalog) => catalog.id === current)
        ? current
        : fresh.catalogs[0]?.id ?? "")
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Could not load stat tree data.")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    if (sessionLoading) return
    if (session && isAdminSession(session)) void load()
    else setLoading(false)
  }, [session, sessionLoading, load])

  const selectedCatalog = useMemo(
    () => data.catalogs.find((catalog) => catalog.id === catalogId) ?? null,
    [catalogId, data.catalogs],
  )
  const cores = useMemo(() => data.astralCores
    .filter((core) => core.catalog_id === catalogId)
    .sort((a, b) => (a.sort_order ?? 999) - (b.sort_order ?? 999) || a.name.localeCompare(b.name)),
  [catalogId, data.astralCores])

  useEffect(() => {
    if (!selectedCatalog) {
      setGraph({ roots: [], nodes: [], connections: [] })
      setSelection(null)
      return
    }
    const prepared = prepareGraph(selectedCatalog, cores)
    setGraph(prepared)
    savedGraphSnapshotRef.current = JSON.stringify(prepared)
    setSelection(null)
    setConnectFrom(null)
    setConnectMode(false)
    setNewNodeCoreId(cores[0]?.id ?? "")
  }, [selectedCatalog?.id, cores])

  const points = useMemo(() => {
    const map = new Map<string, StatTreeStudioBoardPoint>()
    graph.roots.forEach((root) => map.set(statTreeRootId(root.core_id), {
      id: statTreeRootId(root.core_id), x: root.x, y: root.y,
    }))
    graph.nodes.forEach((node) => map.set(node.id, { id: node.id, x: node.x, y: node.y }))
    return map
  }, [graph])

  const selectedNode = selection?.type === "node"
    ? graph.nodes.find((node) => node.id === selection.id) ?? null
    : null
  const selectedRoot = selection?.type === "core"
    ? graph.roots.find((root) => statTreeRootId(root.core_id) === selection.id) ?? null
    : null
  const selectedCore = selectedRoot
    ? cores.find((core) => core.id === selectedRoot.core_id) ?? null
    : null

  const statCounters = useMemo(() => {
    const totals = new Map<StatTreeStat, { count: number; value: number }>()
    graph.nodes.forEach((node) => {
      const current = totals.get(node.stat) ?? { count: 0, value: 0 }
      totals.set(node.stat, {
        count: current.count + 1,
        value: current.value + node.value,
      })
    })
    return [...totals.entries()]
      .map(([stat, total]) => ({
        stat,
        label: getStatTreeStatLabel(stat),
        count: total.count,
        value: total.value,
      }))
      .sort((a, b) => a.label.localeCompare(b.label))
  }, [graph.nodes])

  const updateNode = (nodeId: string, patch: Partial<StatTreeNode>) => {
    setGraph((current) => ({
      ...current,
      nodes: current.nodes.map((node) => node.id === nodeId ? { ...node, ...patch } : node),
    }))
  }

  const updateRoot = (coreId: string, patch: Partial<StatTreeRoot>) => {
    setGraph((current) => ({
      ...current,
      roots: current.roots.map((root) => root.core_id === coreId ? { ...root, ...patch } : root),
    }))
  }

  const addNode = () => {
    if (!newNodeCoreId) return
    const stat: StatTreeStat = "mig"
    const root = graph.roots.find((item) => item.core_id === newNodeCoreId)
    const branchCount = graph.nodes.filter((item) => item.core_id === newNodeCoreId).length
    const rootAngle = root ? Math.atan2(500 - root.y, 500 - root.x) : -Math.PI / 2
    const angle = rootAngle + branchCount * 2.399963
    const distance = 105 + Math.floor(branchCount / 8) * 48
    const origin = root ?? { x: 500 + Math.cos(-Math.PI / 2) * 325, y: 500 + Math.sin(-Math.PI / 2) * 325 }
    const node: StatTreeNode = {
      id: crypto.randomUUID(),
      core_id: newNodeCoreId,
      stat,
      value: defaultStatTreeValue(stat),
      ...clampBoardPosition(
        origin.x + Math.cos(angle) * distance,
        origin.y + Math.sin(angle) * distance,
        425,
      ),
    }
    setGraph((current) => ({ ...current, nodes: [...current.nodes, node] }))
    setSelection({ type: "node", id: node.id })
    setNotice(null)
  }

  const deleteSelectedNode = () => {
    if (!selectedNode) return
    setGraph((current) => ({
      ...current,
      nodes: current.nodes.filter((node) => node.id !== selectedNode.id),
      connections: current.connections.filter((edge) => edge.from_id !== selectedNode.id && edge.to_id !== selectedNode.id),
    }))
    setSelection(null)
  }

  const addRootReward = () => {
    if (!selectedRoot) return
    updateRoot(selectedRoot.core_id, {
      rewards: [...selectedRoot.rewards, { stat: "mig", value: 2 }],
    })
  }

  const updateRootReward = (index: number, patch: Partial<StatTreeReward>) => {
    if (!selectedRoot) return
    updateRoot(selectedRoot.core_id, {
      rewards: selectedRoot.rewards.map((reward, rewardIndex) => rewardIndex === index ? { ...reward, ...patch } : reward),
    })
  }

  const removeRootReward = (index: number) => {
    if (!selectedRoot) return
    updateRoot(selectedRoot.core_id, {
      rewards: selectedRoot.rewards.filter((_, rewardIndex) => rewardIndex !== index),
    })
  }

  const selectBoardPoint = (id: string, type: "core" | "node") => {
    if (!connectMode) {
      setSelection({ type, id })
      return
    }
    if (!connectFrom) {
      setConnectFrom(id)
      setSelection({ type, id })
      return
    }
    if (connectFrom === id) {
      setConnectFrom(null)
      return
    }
    const alreadyConnected = graph.connections.some((edge) =>
      (edge.from_id === connectFrom && edge.to_id === id) ||
      (edge.from_id === id && edge.to_id === connectFrom),
    )
    if (!alreadyConnected) {
      setGraph((current) => ({
        ...current,
        connections: [...current.connections, {
          id: crypto.randomUUID(),
          from_id: connectFrom,
          to_id: id,
        }],
      }))
    }
    setConnectFrom(null)
    setSelection({ type, id })
  }

  const beginDrag = (event: React.PointerEvent<SVGGElement>, id: string, type: "core" | "node") => {
    if (connectMode) return
    event.preventDefault()
    event.stopPropagation()
    setSelection({ type, id })
    dragRef.current = { type, id }
    event.currentTarget.ownerSVGElement?.setPointerCapture(event.pointerId)
  }

  const moveDrag = (event: React.PointerEvent<SVGSVGElement>) => {
    const target = dragRef.current
    const svg = svgRef.current
    if (!target || !svg) return
    const rect = svg.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const rawX = ((event.clientX - rect.left) / rect.width) * 1000
    const rawY = ((event.clientY - rect.top) / rect.height) * 1000
    const maxRadius = target.type === "node" ? 425 : 405
    const dx = rawX - 500
    const dy = rawY - 500
    const distance = Math.hypot(dx, dy)
    const scale = distance > maxRadius ? maxRadius / distance : 1
    const x = 500 + dx * scale
    const y = 500 + dy * scale
    if (target.type === "node") updateNode(target.id, { x, y })
    else updateRoot(target.id.slice("core:".length), { x, y })
  }

  const handleCatalogChange = (nextCatalogId: string) => {
    if (JSON.stringify(graph) !== savedGraphSnapshotRef.current) {
      const discard = window.confirm("You have unsaved changes to this stat constellation. Discard them and switch constellations?")
      if (!discard) return
    }
    setCatalogId(nextCatalogId)
  }

  const save = async () => {
    if (!selectedCatalog) return
    setSaving(true)
    setError(null)
    setNotice(null)
    try {
      await saveCatalogStatTree(selectedCatalog.id, graph)
      invalidateAdminStudioCaches()
      localStorage.removeItem("astral_catalogs_last_fetch")
      await refreshCatalogStore(true)
      const fresh = await fetchAdminAstralCoreData()
      setData(fresh)
      const savedGraph = prepareGraph(fresh.catalogs.find((catalog) => catalog.id === selectedCatalog.id) ?? selectedCatalog, fresh.astralCores.filter((core) => core.catalog_id === selectedCatalog.id))
      setGraph(savedGraph)
      savedGraphSnapshotRef.current = JSON.stringify(savedGraph)
      setNotice("Stat constellation saved.")
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "The stat constellation could not be saved.")
    } finally {
      setSaving(false)
    }
  }

  if (sessionLoading || loading) {
    return <main className="stat-tree-studio-page"><div className="stat-tree-studio-state">Loading Stat Tree Studio…</div></main>
  }
  if (!session || !isAdminSession(session)) return <Navigate to="/studio" replace />

  return (
    <main className="stat-tree-studio-page">
      <header className="stat-tree-studio-header">
        <div><span className="stat-tree-studio-kicker">ADMIN WORKSPACE</span><h1>Stat Tree Studio</h1><p>Build connected stat constellations inside each catalog. Drag roots and stars, then connect any points together.</p></div>
        <button type="button" className="stat-tree-studio-save" onClick={() => void save()} disabled={!selectedCatalog || saving}>{saving ? "Saving…" : "Save constellation"}</button>
      </header>

      {error && <p className="stat-tree-studio-alert is-error" role="alert">{error}</p>}
      {notice && <p className="stat-tree-studio-alert" role="status">{notice}</p>}

      <section className="stat-tree-studio-toolbar">
        <label>Constellation
          <select value={catalogId} onChange={(event) => handleCatalogChange(event.target.value)}>
            {data.catalogs.map((catalog) => <option key={catalog.id} value={catalog.id}>{catalog.name}</option>)}
          </select>
        </label>
        <label>New star branch
          <select value={newNodeCoreId} onChange={(event) => setNewNodeCoreId(event.target.value)} disabled={!cores.length}>
            {cores.map((core) => <option key={core.id} value={core.id}>{core.name}</option>)}
          </select>
        </label>
        <button type="button" onClick={addNode} disabled={!selectedCatalog || !cores.length}>+ Add stat star</button>
        <button type="button" className={connectMode ? "is-active" : ""} onClick={() => { setConnectMode((value) => !value); setConnectFrom(null) }} disabled={!selectedCatalog}>Connect stars</button>
        {connectMode && <span className="stat-tree-connect-hint">{connectFrom ? "Select a second point to connect." : "Select the first point."}</span>}
      </section>

      {!selectedCatalog ? (
        <div className="stat-tree-studio-state">Create or select a constellation first.</div>
      ) : (
        <div className="stat-tree-studio-layout">
          <section className="stat-tree-studio-board-panel">
            <div className="stat-tree-studio-board-heading"><strong>{selectedCatalog.name}</strong><span>{cores.length} class roots · {graph.nodes.length} stat stars · {graph.connections.length} links</span></div>
            {cores.length === 0 ? (
              <div className="stat-tree-studio-state">Assign at least one Astral Core to this constellation before drawing its stat tree.</div>
            ) : (
              <svg
                ref={svgRef}
                className="stat-tree-studio-board"
                viewBox="0 0 1000 1000"
                onPointerMove={moveDrag}
                onPointerUp={() => { dragRef.current = null }}
                onPointerCancel={() => { dragRef.current = null }}
              >
                <defs><radialGradient id="studio-stat-tree-glow"><stop offset="0" stopColor={selectedCatalog.color || "#7aa2f7"} stopOpacity="0.12" /><stop offset="1" stopColor={selectedCatalog.color || "#7aa2f7"} stopOpacity="0" /></radialGradient></defs>
                <circle cx="500" cy="500" r="478" className="stts-board-glow" fill="url(#studio-stat-tree-glow)" />
                <circle cx="500" cy="500" r="468" className="stts-board-circle" />
                <g className="stts-board-grid">
                  <circle cx="500" cy="500" r="300" /><circle cx="500" cy="500" r="150" /><path d="M500 30V970 M30 500H970" />
                </g>
                <g className="stts-board-connections">
                  {graph.connections.map((edge) => {
                    const from = points.get(edge.from_id)
                    const to = points.get(edge.to_id)
                    if (!from || !to) return null
                    return (
                      <g key={edge.id} className="stts-board-edge" onClick={(event) => { event.stopPropagation(); setGraph((current) => ({ ...current, connections: current.connections.filter((item) => item.id !== edge.id) })) }}>
                        <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} className="stts-edge-hit" />
                        <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} className="stts-edge-line" />
                      </g>
                    )
                  })}
                </g>
                {graph.roots.map((root) => {
                  const id = statTreeRootId(root.core_id)
                  const core = cores.find((item) => item.id === root.core_id)
                  if (!core) return null
                  const active = selection?.type === "core" && selection.id === id
                  const connecting = connectFrom === id
                  return (
                    <g key={id} className={`stts-board-core${active ? " is-selected" : ""}${connecting ? " is-connect-source" : ""}`} onPointerDown={(event) => beginDrag(event, id, "core")} onClick={() => selectBoardPoint(id, "core")}>
                      <circle cx={root.x} cy={root.y} r="61" className="stts-core-halo" />
                      <circle cx={root.x} cy={root.y} r="49" className="stts-core-disc" />
                      {core.icon && /^(https?:|\/|data:)/.test(core.icon)
                        ? <image href={core.icon} x={root.x - 21} y={root.y - 34} width="42" height="42" preserveAspectRatio="xMidYMid meet" />
                        : <text x={root.x} y={root.y - 9} className="stts-core-icon">{core.icon || "✦"}</text>}
                      <text x={root.x} y={root.y + 17} className="stts-core-name">{core.name.length > 15 ? `${core.name.slice(0, 13)}…` : core.name}</text>
                      <text x={root.x} y={root.y + 78} className="stts-core-rewards">{root.rewards.map((reward) => displayValue(reward.stat, reward.value)).join(" · ")}</text>
                    </g>
                  )
                })}
                {graph.nodes.map((node) => {
                  const active = selection?.type === "node" && selection.id === node.id
                  const connecting = connectFrom === node.id
                  return (
                    <g key={node.id} className={`stts-board-node${active ? " is-selected" : ""}${connecting ? " is-connect-source" : ""}`} onPointerDown={(event) => beginDrag(event, node.id, "node")} onClick={() => selectBoardPoint(node.id, "node")}>
                      {isPrimaryStatTreeStat(node.stat) ? (
                        <>
                          <rect x={node.x - 42} y={node.y - 42} width="84" height="84" rx="11" className="stts-node-halo stts-node-halo-square" />
                          <rect x={node.x - 33} y={node.y - 33} width="66" height="66" rx="8" className="stts-node-disc stts-node-disc-square" />
                        </>
                      ) : (
                        <>
                          <circle cx={node.x} cy={node.y} r="42" className="stts-node-halo" />
                          <circle cx={node.x} cy={node.y} r="33" className="stts-node-disc" />
                        </>
                      )}
                      <text x={node.x} y={node.y - 2} className="stts-node-stat">{getStatTreeStatLabel(node.stat)}</text>
                      <text x={node.x} y={node.y + 17} className="stts-node-value">{node.value > 0 ? `+${node.value}` : node.value}</text>
                    </g>
                  )
                })}
              </svg>
            )}
            <div className="stat-tree-studio-board-footer">Drag any root or star to position it. Click a line to remove it. Connections can cross between Astral Core branches.</div>
          </section>

          <aside className="stat-tree-studio-inspector">
            {!selection ? (
              <div className="stat-tree-inspector-empty"><span>✧</span><strong>Select a root or star</strong><p>Class roots grant their configured stats for free when unlocked. Each star costs one level.</p></div>
            ) : selectedRoot && selectedCore ? (
              <>
                <span className="stat-tree-studio-kicker">ASTRAL CORE ROOT</span>
                <h2>{selectedCore.name}</h2>
                <p className="stat-tree-inspector-copy">These bonuses are granted automatically when this class is unlocked. The initial class receives them during character creation.</p>
                <div className="stat-tree-rewards-heading"><strong>Unlock stat rewards</strong><button type="button" onClick={addRootReward}>+ Add stat</button></div>
                {selectedRoot.rewards.map((reward, index) => (
                  <div className="stat-tree-reward-row" key={`${reward.stat}-${index}`}>
                    <select value={reward.stat} onChange={(event) => updateRootReward(index, { stat: event.target.value as StatTreeReward["stat"], value: defaultStatTreeValue(event.target.value as StatTreeReward["stat"]) })}>
                      {STAT_TREE_ROOT_STAT_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                    </select>
                    <input aria-label="Stat reward value" type="number" min="1" value={reward.value} onChange={(event) => updateRootReward(index, { value: Math.max(1, Number(event.target.value) || 1) })} />
                    <button type="button" className="stts-remove" onClick={() => removeRootReward(index)} aria-label="Remove stat reward">×</button>
                  </div>
                ))}
                {selectedRoot.rewards.length === 0 && <p className="stat-tree-inspector-empty-copy">No root bonuses configured yet.</p>}
              </>
            ) : selectedNode ? (
              <>
                <span className="stat-tree-studio-kicker">STAT STAR · 1 LEVEL</span>
                <h2>{displayValue(selectedNode.stat, selectedNode.value)}</h2>
                <label>Branch / Astral Core
                  <select value={selectedNode.core_id} onChange={(event) => updateNode(selectedNode.id, { core_id: event.target.value })}>
                    {cores.map((core) => <option key={core.id} value={core.id}>{core.name}</option>)}
                  </select>
                </label>
                <label>Stat
                  <select value={selectedNode.stat} onChange={(event) => {
                    const stat = event.target.value as StatTreeStat
                    updateNode(selectedNode.id, { stat, value: defaultStatTreeValue(stat) })
                  }}>
                    {STAT_TREE_STAT_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </select>
                </label>
                <label>Increase
                  <input type="number" min="1" value={selectedNode.value} onChange={(event) => updateNode(selectedNode.id, { value: Math.max(1, Number(event.target.value) || 1) })} />
                </label>
                <p className="stat-tree-inspector-copy">This upgrade becomes available when it is connected to an unlocked Astral Core root or a stat star the character already owns. Its numeric increase does not change its one-level cost.</p>
                <button type="button" className="stat-tree-delete-node" onClick={deleteSelectedNode}>Delete stat star</button>
              </>
            ) : (
              <div className="stat-tree-inspector-empty"><strong>Selection unavailable</strong><button type="button" onClick={() => setSelection(null)}>Clear</button></div>
            )}

            <section className="stat-tree-stat-counter" aria-label="Constellation stat star counters">
              <header>
                <strong>Stat star counters</strong>
                <span>{graph.nodes.length} total</span>
              </header>
              {statCounters.length === 0 ? (
                <p>No stat stars in this constellation yet.</p>
              ) : (
                <table>
                  <thead>
                    <tr><th>Stat</th><th>Stars</th><th>Total</th></tr>
                  </thead>
                  <tbody>
                    {statCounters.map((entry) => (
                      <tr key={entry.stat}>
                        <th scope="row">{entry.label}</th>
                        <td>{entry.count}</td>
                        <td>{entry.value > 0 ? "+" + entry.value : entry.value}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          </aside>
        </div>
      )}
    </main>
  )
}
