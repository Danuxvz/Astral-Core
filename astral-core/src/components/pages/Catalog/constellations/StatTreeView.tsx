import type { AstralCore, StatUpgrade } from "../../../../types/Types"
import { STAT_LABELS } from "../../Catalog/skills/skillsConfig"

interface StatTreeViewProps {
  cores: AstralCore[]
}

function statLabel(stat: StatUpgrade["stat"], value: number): string {
  if (stat === "any") {
    return value >= 0 ? "Stat Up!" : "Stat Down!"
  }
  return STAT_LABELS[stat] ?? stat.toUpperCase()
}

function statValue(value: number): string {
  if (value > 0) return `+${value}`
  return `${value}`
}

export default function StatTreeView({ cores }: StatTreeViewProps) {
  if (cores.length === 0) {
    return (
      <div className="stat-tree-empty">
        Esta constelación no tiene astral cores todavía.
      </div>
    )
  }

  return (
    <div className="stat-tree-grid">
      {cores.map((core) => {
        const upgrades = core.stat_upgrades ?? {}
        const tiers = Object.keys(upgrades)
          .map(Number)
          .filter((n) => !isNaN(n))
          .sort((a, b) => a - b)

        return (
          <div key={core.id} className="stat-tree-card">
            <header className="stat-tree-card-header">
              <span className="stat-tree-card-icon">
                {core.icon || "◆"}
              </span>
              <span className="stat-tree-card-name">{core.name}</span>
            </header>

            {tiers.length === 0 ? (
              <div className="stat-tree-empty-card">
                Sin árbol de stats definido.
              </div>
            ) : (
              tiers.map((tier) => {
                const steps = upgrades[String(tier)] ?? []
                return (
                  <div key={tier} className="stat-tree-tier">
                    <div className="stat-tree-tier-label">Tier {tier}</div>
                    <div className="stat-tree-chain">
                      {steps.map((step, idx) => (
                        <div key={idx} className="stat-tree-chain-row">
                          <div className="stat-tree-node">
                            <span className="stat-tree-node-stat">
                              {statLabel(step.stat, step.value)}
                            </span>
                            <span
                              className={
                                "stat-tree-node-value" +
                                (step.value < 0 ? " is-negative" : "")
                              }
                            >
                              {statValue(step.value)}
                            </span>
                          </div>
                          {idx < steps.length - 1 && (
                            <span
                              className="stat-tree-arrow"
                              aria-hidden="true"
                            >
                              ↓
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )
              })
            )}
          </div>
        )
      })}
    </div>
  )
}