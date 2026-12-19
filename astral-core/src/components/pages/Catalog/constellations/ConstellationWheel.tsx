import { useMemo } from "react"
import type { AstralCore, Catalog } from "../../../../types/Types"
import { donutSlicePath, polarToCartesian } from "./geometry"

interface ConstellationWheelProps {
  catalogs: Catalog[]
  coresByCatalog: Record<string, AstralCore[]>
  onSelect: (catalog: Catalog) => void
}

const VIEW = 720
const CENTER = VIEW / 2

// Ring geometry — outer constellations live between these radii
const RING_INNER = 78
const RING_OUTER = 300

// Hub (Abyssal)
const HUB_RADIUS = 70

// Label & core placement radii (from center)
const LABEL_RADIUS = 218
const CORE_RADIUS = 122
const CORE_ICON_RADIUS = 18

export default function ConstellationWheel({
  catalogs,
  coresByCatalog,
  onSelect,
}: ConstellationWheelProps) {
  const central = catalogs.find((c) => c.is_central) ?? null
  const ringCatalogs = useMemo(() => {
    return catalogs
      .filter((c) => !c.is_central)
      .sort((a, b) => {
        const ap = a.alignment_position ?? 999
        const bp = b.alignment_position ?? 999
        if (ap !== bp) return ap - bp
        return a.name.localeCompare(b.name)
      })
  }, [catalogs])

  if (ringCatalogs.length === 0) {
    return (
      <div className="constellation-wheel-empty">
        No hay constelaciones todavía.
      </div>
    )
  }

  const n = ringCatalogs.length
  const sliceAngle = 360 / n

  return (
    <div className="constellation-wheel-wrap">
      <svg
        viewBox={`0 0 ${VIEW} ${VIEW}`}
        className="constellation-wheel"
        role="group"
        aria-label="Rueda de constelaciones"
      >
        {/* ── Ring slices ──────────────────────────── */}
        {ringCatalogs.map((catalog, i) => {
          const centerAngle = i * sliceAngle
          const startAngle = centerAngle - sliceAngle / 2
          const endAngle = centerAngle + sliceAngle / 2
          const color = catalog.color || "#7aa2f7"

          const slice = donutSlicePath(
            CENTER,
            CENTER,
            RING_OUTER,
            RING_INNER,
            startAngle,
            endAngle
          )

          const labelPos = polarToCartesian(
            CENTER,
            CENTER,
            LABEL_RADIUS,
            centerAngle
          )

          const cores = coresByCatalog[catalog.id] ?? []
          const spread = Math.min(sliceAngle * 0.62, 55)
          const corePositions = cores.map((core, j) => {
            const offset =
              cores.length > 1
                ? (j / (cores.length - 1) - 0.5) * spread
                : 0
            const pos = polarToCartesian(
              CENTER,
              CENTER,
              CORE_RADIUS,
              centerAngle + offset
            )
            return { core, pos }
          })

          return (
            <g
              key={catalog.id}
              className="constellation-slice"
              onClick={() => onSelect(catalog)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault()
                  onSelect(catalog)
                }
              }}
            >
              <path
                d={slice}
                fill={color}
                fillOpacity={0.22}
                stroke={color}
                strokeOpacity={0.8}
                strokeWidth={1.5}
              />

              {/* Core icons at inner ring */}
              {corePositions.map(({ core, pos }) => (
                <g key={core.id} pointerEvents="none">
                  <circle
                    cx={pos.x}
                    cy={pos.y}
                    r={CORE_ICON_RADIUS}
                    fill="#0b1a2f"
                    stroke={color}
                    strokeWidth={1.5}
                  />
                  <text
                    x={pos.x}
                    y={pos.y + 4}
                    textAnchor="middle"
                    fontSize={13}
                  >
                    {core.icon || "◆"}
                  </text>
                </g>
              ))}

              {/* Constellation label at outer ring */}
              <text
                x={labelPos.x}
                y={labelPos.y}
                textAnchor="middle"
                dominantBaseline="middle"
                fontSize={17}
                fontWeight={700}
                fill="#e0e8ff"
                pointerEvents="none"
              >
                {catalog.name}
              </text>
            </g>
          )
        })}

        {/* ── Central hub (Abyssal) ─────────────────── */}
        {central && (
          <g
            className="constellation-hub"
            onClick={() => onSelect(central)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault()
                onSelect(central)
              }
            }}
          >
            <circle
              cx={CENTER}
              cy={CENTER}
              r={HUB_RADIUS}
              fill={central.color || "#4b5563"}
              fillOpacity={0.35}
              stroke={central.color || "#4b5563"}
              strokeWidth={2}
              strokeOpacity={0.85}
            />
            <text
              x={CENTER}
              y={CENTER - 6}
              textAnchor="middle"
              fontSize={11}
              fill="#e0e8ff"
              fontWeight={700}
              pointerEvents="none"
            >
              {central.name}
            </text>
            <text
              x={CENTER}
              y={CENTER + 10}
              textAnchor="middle"
              fontSize={9}
              fill="#9ab4e6"
              pointerEvents="none"
            >
              central
            </text>
          </g>
        )}
      </svg>
    </div>
  )
}