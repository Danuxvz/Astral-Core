import { useMemo } from "react"
import type { AstralCore, Catalog, Module } from "../../../../types/Types"
import { donutSlicePath, polarToCartesian } from "./geometry"
import CatalogModuleIcon from "../../../ui/CatalogModuleIcon"

interface ConstellationWheelProps {
  catalogs: Catalog[]
  coresByCatalog: Record<string, AstralCore[]>
  onSelect: (catalog: Catalog) => void
  /** Optional module lookup used only by the Catalog wheel. */
  modulesById?: Record<string, Module>
  /** Keep the shared Character Manager wheels free of Catalog module badges. */
  showModuleIcons?: boolean
  /** Rotate the wheel so this constellation occupies the twelve-o'clock position. */
  anchorCatalogId?: string | null
  selectedCatalogId?: string | null
  /** Catalogs remain inspectable but are visually locked/dimmed. */
  dimmedCatalogIds?: string[]
}

const EMPTY_MODULES_BY_ID: Record<string, Module> = {}
const VIEW = 720
const CENTER = VIEW / 2
const RING_INNER = 78
const RING_OUTER = 300
const HUB_RADIUS = 70
const LABEL_RADIUS = 218
const CORE_RADIUS = 122
const CORE_ICON_RADIUS = 18
const MODULE_RADIUS = 258
const MODULE_SIZE = 34
const MODULE_DISPLAY_LIMIT = 14

export default function ConstellationWheel({
  catalogs,
  coresByCatalog,
  onSelect,
  modulesById = EMPTY_MODULES_BY_ID,
  showModuleIcons = false,
  anchorCatalogId = null,
  selectedCatalogId = null,
  dimmedCatalogIds = [],
}: ConstellationWheelProps) {
  const central = catalogs.find((catalog) => catalog.is_central) ?? null
  const ringCatalogs = useMemo(() => catalogs
    .filter((catalog) => !catalog.is_central)
    .sort((a, b) => {
      const ap = a.alignment_position ?? 999
      const bp = b.alignment_position ?? 999
      return ap - bp || a.name.localeCompare(b.name)
    }), [catalogs])
  const dimmedIds = useMemo(() => new Set(dimmedCatalogIds), [dimmedCatalogIds])
  const anchorIndex = anchorCatalogId ? ringCatalogs.findIndex((catalog) => catalog.id === anchorCatalogId) : -1
  const rotationIndex = anchorIndex >= 0 ? anchorIndex : 0

  if (ringCatalogs.length === 0) return <div className="constellation-wheel-empty">No hay constelaciones todavía.</div>
  const n = ringCatalogs.length
  const sliceAngle = 360 / n

  return <div className="constellation-wheel-wrap">
    <svg viewBox={`0 0 ${VIEW} ${VIEW}`} className="constellation-wheel" role="group" aria-label="Rueda de constelaciones">
      {ringCatalogs.map((catalog, index) => {
        const displayIndex = (index - rotationIndex + n) % n
        const centerAngle = displayIndex * sliceAngle
        const startAngle = centerAngle - sliceAngle / 2
        const endAngle = centerAngle + sliceAngle / 2
        const color = catalog.color || "#7aa2f7"
        const isDimmed = dimmedIds.has(catalog.id)
        const isSelected = selectedCatalogId === catalog.id
        const slice = donutSlicePath(CENTER, CENTER, RING_OUTER, RING_INNER, startAngle, endAngle)
        const labelPos = polarToCartesian(CENTER, CENTER, LABEL_RADIUS, centerAngle)
        const cores = coresByCatalog[catalog.id] ?? []
        const modules: Module[] = showModuleIcons
          ? (catalog.modules ?? []).map((id) => modulesById[id]).filter((module): module is Module => Boolean(module)).slice(0, MODULE_DISPLAY_LIMIT)
          : []
        const moduleSpread = Math.min(Math.max(sliceAngle * 0.72, 12), 78)
        const modulePositions = modules.map((module, moduleIndex) => {
          const offset = modules.length > 1 ? (moduleIndex / (modules.length - 1) - 0.5) * moduleSpread : 0
          const radius = moduleIndex % 2 === 0 ? MODULE_RADIUS : MODULE_RADIUS - 22
          return { module, pos: polarToCartesian(CENTER, CENTER, radius, centerAngle + offset) }
        })
        const coreSpread = Math.min(sliceAngle * 0.62, 55)
        const corePositions = cores.map((core, coreIndex) => {
          const offset = cores.length > 1 ? (coreIndex / (cores.length - 1) - 0.5) * coreSpread : 0
          return { core, pos: polarToCartesian(CENTER, CENTER, CORE_RADIUS, centerAngle + offset) }
        })

        return <g
          key={catalog.id}
          className={`constellation-slice${isDimmed ? " is-dimmed" : ""}${isSelected ? " is-selected" : ""}`}
          onClick={() => onSelect(catalog)}
          role="button"
          tabIndex={0}
          aria-label={`${catalog.name}${isDimmed ? ", locked content" : ""}`}
          aria-pressed={isSelected}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault()
              onSelect(catalog)
            }
          }}
        >
          <path d={slice} fill={color} fillOpacity={0.22} stroke={color} strokeOpacity={0.8} strokeWidth={1.5} />
          {modulePositions.map(({ module, pos }) => <foreignObject
            key={module.id}
            x={pos.x - MODULE_SIZE / 2}
            y={pos.y - MODULE_SIZE / 2}
            width={MODULE_SIZE}
            height={MODULE_SIZE}
            pointerEvents="none"
          ><div xmlns="http://www.w3.org/1999/xhtml" className="constellation-wheel-module-icon"><CatalogModuleIcon module={module} alt={module.name} size={MODULE_SIZE - 4} catalogContext={catalog} /></div></foreignObject>)}
          {/* Draw Astral Core markers after the module badges so they stay in the foreground. */}
          {corePositions.map(({ core, pos }) => <g key={core.id} pointerEvents="none">
            <circle cx={pos.x} cy={pos.y} r={CORE_ICON_RADIUS} fill="#0b1a2f" stroke={color} strokeWidth={1.5} />
            <text x={pos.x} y={pos.y + 4} textAnchor="middle" fontSize={13}>{core.icon || "◆"}</text>
          </g>)}
          <text x={labelPos.x} y={labelPos.y} textAnchor="middle" dominantBaseline="middle" fontSize={17} fontWeight={700} fill="#e0e8ff" pointerEvents="none">{catalog.name}</text>
        </g>
      })}

      {central && <g
        className={`constellation-hub${dimmedIds.has(central.id) ? " is-dimmed" : ""}${selectedCatalogId === central.id ? " is-selected" : ""}`}
        onClick={() => onSelect(central)}
        role="button"
        tabIndex={0}
        aria-label={`${central.name}${dimmedIds.has(central.id) ? ", locked content" : ""}`}
        aria-pressed={selectedCatalogId === central.id}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault()
            onSelect(central)
          }
        }}
      >
        <circle cx={CENTER} cy={CENTER} r={HUB_RADIUS} fill={central.color || "#4b5563"} fillOpacity={0.35} stroke={central.color || "#4b5563"} strokeWidth={2} strokeOpacity={0.85} />
        <text x={CENTER} y={CENTER} textAnchor="middle" fontSize={11} fill="#e0e8ff" fontWeight={700} pointerEvents="none">{central.name}</text>
      </g>}
    </svg>
  </div>
}
